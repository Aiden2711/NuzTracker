using System.Buffers.Binary;
using System.Collections.Concurrent;
using System.Text;
using System.Text.Json;
using Microsoft.Extensions.Hosting;

namespace NuzTracker.Api.Sync;

public sealed record SyncStatusDto(
    bool Enabled,
    string Mode,
    string Host,
    int Port,
    string? PairCode,
    bool Connected,
    string? GameCode,
    string? GameLabel,
    DateTimeOffset? LastSeenAt,
    string? LastError,
    BattleOpponent? Opponent,
    SyncPolicy Policy
);

public sealed record SyncTestResult(
    bool Ok,
    string? Status,
    string? GameCode,
    string? GameLabel,
    string? Error
);

public sealed class EmulatorSyncService(
    RunStore store,
    LockstepDataService data,
    SaveWatcher watcher,
    LuaBridgeServer bridge
) : BackgroundService
{
    private const int TickMs = 3000;
    private const int BackoffMaxMs = 60_000;
    private const int BadgeRetryMs = 30_000;
    private const int BattleRetryMs = 10_000;
    private const int Gen4BattleRetryMs = 5_000;
    private const int Gen4BattlePiece = 0x40000;
    private const uint Gen4BattleHint = 0x022c0000u;
    private const int Gen4EnemyPartyReach = 0x8000;

    private readonly ConcurrentDictionary<string, LiveState> _live = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<string, BattleOpponent?> _opponents = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<string, (DateTimeOffset? LastSeenAt, string? LastError, string? GameCode)> _statusCache = new(StringComparer.Ordinal);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        var disabled = string.Equals(Environment.GetEnvironmentVariable("NUZTRACKER_SYNC"), "off", StringComparison.OrdinalIgnoreCase);
        if (disabled) return;

        var envPort = Environment.GetEnvironmentVariable("NUZTRACKER_BRIDGE_PORT");
        var bridgePort = int.TryParse(envPort, out var p) && p > 0 ? p : LuaBridgeServer.DefaultBridgePort;
        bridge.Start(bridgePort, code => store.FindByPairCode(code) is not null);

        while (!stoppingToken.IsCancellationRequested)
        {
            try
            {
                await TickAsync(stoppingToken);
            }
            catch (OperationCanceledException) when (stoppingToken.IsCancellationRequested)
            {
                break;
            }
            catch (Exception ex)
            {
                Console.Error.WriteLine($"[NuzTracker] auto-tracking tick error: {ex.Message}");
            }

            try
            {
                await Task.Delay(TickMs, stoppingToken);
            }
            catch (OperationCanceledException)
            {
                break;
            }
        }

        foreach (var state in _live.Values)
            state.Client.Close();
        _live.Clear();
    }

    public BattleOpponent? GetOpponent(string runId) =>
        _opponents.TryGetValue(runId, out var opp) ? opp : null;

    public SyncStatusDto GetStatus(string runId)
    {
        var run = store.Get(runId);
        var cfg = run?.SyncConfig ?? new EmulatorSyncConfig();
        _statusCache.TryGetValue(runId, out var cached);
        _live.TryGetValue(runId, out var state);
        var opp = GetOpponent(runId);

        var gameCode = state?.GameCode ?? cached.GameCode;
        var lastError = state?.LastError ?? cached.LastError;
        var lastSeen = state?.LastSeenAt ?? cached.LastSeenAt;
        var connected = cfg.Enabled && lastSeen.HasValue && (DateTimeOffset.UtcNow - lastSeen.Value).TotalSeconds < 20 && lastError is null;

        return new SyncStatusDto(
            cfg.Enabled,
            cfg.Mode,
            cfg.Host,
            cfg.Port,
            cfg.PairCode,
            connected,
            gameCode,
            gameCode is not null ? EmulatorProfiles.GameLabel(gameCode) : null,
            lastSeen,
            lastError,
            opp,
            cfg.Policy
        );
    }

    public async Task<SyncTestResult> TestConnectionAsync(string mode, string host, int port, string? pairCode, CancellationToken ct)
    {
        if (mode == "lua")
        {
            if (string.IsNullOrWhiteSpace(pairCode))
                return new SyncTestResult(false, null, null, null, "Pair code is required for Lua script mode.");
            var bc = new BridgeClient(bridge, pairCode);
            var st = await bc.StatusAsync(ct);
            if (st is null)
                return new SyncTestResult(false, null, null, null, "Lua script is not connected yet.");
            var code = await ReadGameCodeAsync(bc, ct);
            return new SyncTestResult(true, st, code, code is not null ? EmulatorProfiles.GameLabel(code) : null, null);
        }

        if (mode == "retroarch")
        {
            if (!HostAllowlist.IsHostShaped(host))
                return new SyncTestResult(false, null, null, null, "Invalid host name or IP.");
            if (port is < 1 or > 65535)
                return new SyncTestResult(false, null, null, null, "Port must be between 1 and 65535.");

            var ra = new RetroArchUdpClient(host, port);
            try
            {
                var st = await ra.StatusAsync(ct);
                if (st is null)
                {
                    var ver = await ra.VersionAsync(ct);
                    if (ver is null)
                        return new SyncTestResult(false, null, null, null, "No response from RetroArch (check Network Commands and private/local IP allowlist).");
                    return new SyncTestResult(true, $"RetroArch {ver} (no game loaded)", null, null, null);
                }
                var code = st.Contains("PLAYING", StringComparison.OrdinalIgnoreCase) || st.Contains("PAUSED", StringComparison.OrdinalIgnoreCase)
                    ? await ReadGameCodeAsync(ra, ct)
                    : null;
                return new SyncTestResult(true, st, code, code is not null ? EmulatorProfiles.GameLabel(code) : null, null);
            }
            finally
            {
                ra.Close();
            }
        }

        return new SyncTestResult(false, null, null, null, "Auto-tracking mode is set to off.");
    }

    public static string? GenerateScript(string target, string host, int port, string pairCode)
    {
        var safeHost = SanitizeConfigString(string.IsNullOrWhiteSpace(host) ? "127.0.0.1" : host);
        var safePort = Math.Clamp(port <= 0 ? LuaBridgeServer.DefaultBridgePort : port, 1, 65535);
        var safeCode = SanitizeConfigString(string.IsNullOrWhiteSpace(pairCode) ? "PASTE-CODE" : pairCode);

        if (target == "bizhawk-bat")
        {
            return $"@echo off\r\nstart \"\" \"%~dp0EmuHawk.exe\" --socket_ip={safeHost} --socket_port={safePort}\r\n";
        }

        var fileName = target.ToLowerInvariant() switch
        {
            "mgba" => "lockstep-mgba.lua",
            "bizhawk" => "lockstep-bizhawk.lua",
            "desmume" => "lockstep-desmume.lua",
            _ => null
        };
        if (fileName is null) return null;

        var dir = LocateEmulatorsDir();
        if (dir is null) return null;
        var path = Path.Combine(dir, fileName);
        if (!File.Exists(path)) return null;

        var template = File.ReadAllText(path, Encoding.UTF8);
        return template
            .Replace("local LOCKSTEP_HOST = \"192.168.1.20\"", $"local LOCKSTEP_HOST = \"{safeHost}\"")
            .Replace("local LOCKSTEP_PORT = 55356", $"local LOCKSTEP_PORT = {safePort}")
            .Replace("local PAIR_CODE = \"PASTE-CODE\"", $"local PAIR_CODE = \"{safeCode}\"");
    }

    private static string SanitizeConfigString(string value) =>
        new(value.Where(c => !char.IsControl(c) && c != '"' && c != '\\' && c != '&' && c != '|' && c != '>' && c != '<').ToArray());

    private static string? LocateEmulatorsDir()
    {
        var env = Environment.GetEnvironmentVariable("NUZTRACKER_DATA_DIR");
        if (!string.IsNullOrWhiteSpace(env))
        {
            var candidate = Path.Combine(env, "..", "emulators");
            if (Directory.Exists(candidate)) return Path.GetFullPath(candidate);
        }
        var current = new DirectoryInfo(AppContext.BaseDirectory);
        for (var i = 0; i < 8 && current is not null; i++)
        {
            var candidate = Path.Combine(current.FullName, "data", "emulators");
            if (Directory.Exists(candidate)) return candidate;
            current = current.Parent;
        }
        var cwd = Path.Combine(Directory.GetCurrentDirectory(), "data", "emulators");
        return Directory.Exists(cwd) ? cwd : null;
    }

    private async Task TickAsync(CancellationToken ct)
    {
        var runs = store.List().Where(r => r.SyncConfig.Enabled && r.SyncConfig.Mode != "none").ToList();
        var wantedIds = runs.Select(r => r.Id).ToHashSet(StringComparer.Ordinal);

        foreach (var existingId in _live.Keys.ToList())
        {
            if (!wantedIds.Contains(existingId) && _live.TryRemove(existingId, out var removed))
            {
                removed.Client.Close();
                if (_opponents.TryRemove(existingId, out var prevOpp) && prevOpp is not null)
                    watcher.Broadcast(existingId, new { type = "opponent", opponent = (BattleOpponent?)null });
            }
        }

        await Task.WhenAll(runs.Select(async run =>
        {
            var cfg = run.SyncConfig;
            var target = cfg.Mode == "lua"
                ? $"lua:{cfg.PairCode}"
                : $"retroarch:{cfg.Host}:{cfg.Port}";

            var state = _live.GetOrAdd(run.Id, _ => new LiveState(target, CreateClient(cfg)));
            if (!string.Equals(state.Target, target, StringComparison.Ordinal))
            {
                state.Client.Close();
                state = new LiveState(target, CreateClient(cfg));
                _live[run.Id] = state;
            }

            if (state.Busy || DateTimeOffset.UtcNow < state.NextTryAt) return;
            state.Busy = true;
            try
            {
                await PollRunAsync(run.Id, state, ct);
            }
            catch (Exception ex)
            {
                RecordFailure(run.Id, state, ex.Message);
            }
            finally
            {
                state.Busy = false;
            }
        }));
    }

    private IMemoryClient CreateClient(EmulatorSyncConfig cfg) =>
        cfg.Mode == "lua"
            ? new BridgeClient(bridge, cfg.PairCode)
            : new RetroArchUdpClient(cfg.Host, cfg.Port);

    private void RecordFailure(string runId, LiveState state, string error)
    {
        state.Failures++;
        var delayMs = Math.Min(BackoffMaxMs, 3000 * (1 << Math.Min(state.Failures, 5)));
        state.NextTryAt = DateTimeOffset.UtcNow.AddMilliseconds(delayMs);
        state.Profile = null;
        state.PartyAddress = null;
        state.BattleAt = null;
        state.EnemyPartyAt = null;
        state.LastError = error;
        _statusCache[runId] = (state.LastSeenAt, error, state.GameCode);
    }

    private static async Task<string?> ReadGameCodeAsync(IMemoryClient client, CancellationToken ct)
    {
        foreach (var gen in new[] { 3, 4 })
        {
            var bytes = await client.ReadAsync(EmulatorProfiles.GameCodeAddress[gen], 4, ct);
            if (bytes is null || bytes.Length < 4) continue;
            var code = Encoding.ASCII.GetString(bytes);
            if (EmulatorProfiles.ProfileFor(code) is not null)
                return code;
        }
        return null;
    }

    private async Task PollRunAsync(string runId, LiveState state, CancellationToken ct)
    {
        var run = store.Get(runId);
        if (run is null || !run.SyncConfig.Enabled) return;
        var packId = data.ResolvePackId(run.GameVersion, run.PackId);

        if (state.Profile is null)
        {
            var status = await state.Client.StatusAsync(ct);
            if (status is null)
            {
                RecordFailure(runId, state, run.SyncConfig.Mode == "lua" ? "scriptOffline" : "unreachable");
                return;
            }
            if (!status.Contains("PLAYING", StringComparison.OrdinalIgnoreCase) && !status.Contains("PAUSED", StringComparison.OrdinalIgnoreCase))
            {
                RecordFailure(runId, state, "noGame");
                return;
            }

            var code = await ReadGameCodeAsync(state.Client, ct);
            var profile = EmulatorProfiles.ProfileFor(code);
            if (code is null || profile is null)
            {
                RecordFailure(runId, state, "unknownGame");
                return;
            }

            if (EmulatorProfiles.PacksByEngine.TryGetValue(profile.Engine, out var validPacks) &&
                !validPacks.Contains(packId, StringComparer.OrdinalIgnoreCase) &&
                data.GetGameInfo(packId)?.Generation != profile.Generation)
            {
                RecordFailure(runId, state, $"wrongGame:{code}");
                return;
            }

            state.Profile = profile;
            state.GameCode = code;
        }

        var prof = state.Profile;
        var gen3Map = prof.Generation == 3 ? data.GetGen3InternalToNational() : null;
        var slotSize = prof.Generation == 3 ? RamPokemonDecoder.Gen3PartySize : RamPokemonDecoder.Gen4PartySize;

        if (state.PartyAddress is null && !await LocateAsync(state, gen3Map, ct))
        {
            RecordFailure(runId, state, "teamNotFound");
            return;
        }

        var rawParty = await state.Client.ReadAsync(state.PartyAddress!.Value, slotSize * RamPokemonDecoder.PartySlots, ct);
        if (rawParty is null)
        {
            RecordFailure(runId, state, "unreachable");
            return;
        }

        var party = new List<GameMon>(6);
        for (var s = 0; s < RamPokemonDecoder.PartySlots; s++)
        {
            var slice = rawParty.AsSpan(s * slotSize, slotSize);
            var mon = prof.Generation == 3
                ? RamPokemonDecoder.DecodeGen3Mon(slice, gen3Map)
                : RamPokemonDecoder.DecodeGen4Mon(slice);
            if (mon is null) break;
            party.Add(mon);
        }

        if (party.Count == 0)
        {
            state.PartyAddress = null;
            return;
        }

        await ReadBoxSliceAsync(state, gen3Map, ct);

        if (prof.Generation == 3)
            await ReadFightGen3Async(run.Id, state, gen3Map, ct);
        else
            await ReadFightGen4Async(run.Id, state, party, ct);

        if (prof.Generation == 3 && state.BadgeReadAsync is null && DateTimeOffset.UtcNow >= state.BadgeRetryAt)
        {
            state.BadgeRetryAt = DateTimeOffset.UtcNow.AddMilliseconds(BadgeRetryMs);
            await AnchorGen3BadgesFreshAsync(state, party, gen3Map, ct);
        }

        var badges = state.BadgeReadAsync is not null ? await state.BadgeReadAsync(ct) : null;

        var trainers = data.GetTrainers(packId);
        var trainerCaps = new Dictionary<int, int>();
        foreach (var list in trainers.Values)
        {
            foreach (var tr in list)
            {
                if (tr.LevelCapId is int capId && tr.GameTrainerId is int gtId && !trainerCaps.ContainsKey(gtId))
                    trainerCaps[gtId] = capId;
            }
        }

        int[]? wonTrainers = null;
        if (badges is not null && state.Flags is not null && prof.BadgeFlags?.TrainerFlags is int trainerStart)
            wonTrainers = trainerCaps.Keys.Where(id => RamPokemonDecoder.FlagSet(state.Flags, trainerStart + id)).ToArray();

        var hash = JsonSerializer.Serialize(new
        {
            p = party.Select(m => new { m.GameKey, m.Species, m.Hp, m.Nickname }),
            b = badges,
            t = wonTrainers,
            box = state.Box.Keys.OrderBy(k => k).ToArray()
        });

        var stable = string.Equals(hash, state.LastHash, StringComparison.Ordinal);
        state.LastHash = hash;
        state.Failures = 0;
        state.LastError = null;
        state.LastSeenAt = DateTimeOffset.UtcNow;
        _statusCache[runId] = (state.LastSeenAt, null, state.GameCode);

        if (!stable) return;

        // Re-fetch latest run before applying to avoid overwriting recent user edits
        var latestRun = store.Get(runId);
        if (latestRun is null) return;

        var ctx = BuildReconcileContext(latestRun, packId, trainerCaps);
        var steps = RamSyncReconciler.Reconcile(new ReconcileInput(party, [.. state.Box.Values], badges, wonTrainers), ctx);
        if (steps.Count > 0 && RamSyncReconciler.ApplySoloSyncSteps(latestRun, steps, party, data))
        {
            store.Save(latestRun);
            watcher.Broadcast(latestRun.Id, new { type = "sync", run = latestRun });
        }
    }

    private ReconcileContext BuildReconcileContext(Run run, string packId, Dictionary<int, int> trainerCaps)
    {
        var dex = data.GetPokemonForPack(packId);
        var byId = dex.ToDictionary(p => p.Id);
        var encTable = data.GetEncounters(packId);
        var routes = data.GetRoutes(packId);
        var routeFamilies = new Dictionary<int, HashSet<int>>();
        foreach (var (ridStr, slots) in encTable)
        {
            if (int.TryParse(ridStr, out var rid))
                routeFamilies[rid] = slots.Select(s => byId.TryGetValue(s.PokemonId, out var sp) ? sp.FamilyId : s.PokemonId).ToHashSet();
        }

        var hidden = run.HiddenRouteIds.ToHashSet();
        var activeRoutes = routes.Where(r => !hidden.Contains(r.Id) && (run.Encounters.Count == 0 || run.Encounters.Any(e => e.LocationId == r.Id))).ToList();
        var staticPlaces = RamSyncReconciler.StaticPlacesOf(activeRoutes.Select(r => (r.Id, r.Type, r.Names.GetValueOrDefault("en"))));
        var starterId = activeRoutes.FirstOrDefault(r => RamSyncReconciler.IsStarterRoute(r.Names.GetValueOrDefault("en")))?.Id;

        var caps = data.GetLevelCaps(packId);
        var badgeCaps = caps.Where(c => c.Badge is not null).Take(8).Select(c => (int?)c.Id).ToArray();
        var defeatedCaps = run.DefeatedBosses.Where(b => b.LevelCapId.HasValue).Select(b => b.LevelCapId!.Value).ToHashSet();

        var knownEncounters = new List<KnownSyncEncounter>();
        foreach (var enc in run.Encounters)
        {
            if (enc.TrackedPokemonId is null) continue;
            var mon = run.Pokemon.FirstOrDefault(p => p.Id == enc.TrackedPokemonId);
            if (mon is null) continue;
            knownEncounters.Add(new KnownSyncEncounter(
                enc.LocationId,
                enc.CaughtSpeciesId ?? mon.SpeciesId,
                mon.SpeciesId,
                mon.Nickname,
                mon.GameKey,
                mon.Status is "Party" or "Boxed"
            ));
        }

        return new ReconcileContext
        {
            Encounters = knownEncounters,
            Locations = data.GetLocationsMap(packId),
            RouteIds = activeRoutes.Select(r => r.Id).ToList(),
            StaticRouteIds = activeRoutes.Where(r => r.Type == "static").Select(r => r.Id).ToHashSet(),
            StaticPlaces = staticPlaces,
            StarterRouteId = starterId,
            RouteFamilies = rid => routeFamilies.GetValueOrDefault(rid) ?? [],
            FamilyOf = id => byId.TryGetValue(id, out var sp) ? sp.FamilyId : id,
            InDex = id => byId.ContainsKey(id),
            BadgeCaps = badgeCaps,
            TrainerCaps = trainerCaps,
            DefeatedCapIds = defeatedCaps,
            IsDefaultName = (id, name) => byId.TryGetValue(id, out var sp) && sp.Names.Values.Any(n => string.Equals(n, name, StringComparison.OrdinalIgnoreCase)),
            LastTakenNicknames = run.SyncConfig.LastTakenNicknames,
            OpenDeathKeys = run.DiffEvents.Where(e => !e.IsResolved && e.EventType == "FaintDetected" && e.SyncKey is not null).Select(e => e.SyncKey!).ToHashSet(),
            OpenCatchKeys = run.DiffEvents.Where(e => !e.IsResolved && e.EventType == "ProposeCatch" && e.SyncKey is not null).Select(e => e.SyncKey!).ToHashSet(),
            OpenBadgeKeys = run.DiffEvents.Where(e => !e.IsResolved && e.EventType == "ProposeBadge" && e.SyncKey is not null).Select(e => e.SyncKey!).ToHashSet(),
            Policy = run.SyncConfig.Policy
        };
    }

    private async Task<bool> LocateAsync(LiveState state, Dictionary<string, int>? gen3Map, CancellationToken ct)
    {
        var prof = state.Profile!;
        foreach (var region in prof.Regions)
        {
            var mem = await state.Client.ReadAsync(region.BaseAddress, region.Length, ct);
            if (mem is null) continue;

            var windows = RamPokemonDecoder.FindPartyWindows(mem, region.BaseAddress, prof.Generation, gen3Map);
            var partyBytes = prof.Generation == 3 ? 600 : 1416;
            bool IsTeamOrEmptyAt(uint addr)
            {
                var atLong = (long)addr - region.BaseAddress;
                if (atLong < 0 || atLong + partyBytes > mem.Length) return false;
                var at = (int)atLong;
                return windows.Any(w => w.Address == addr) || RamPokemonDecoder.IsEmptySlot(mem, at, prof.Generation, isParty: true);
            }
            bool IsSaveCopy(PartyWindow w)
            {
                if (prof.Generation != 3) return false;
                var atLong = (long)w.Address - region.BaseAddress;
                return atLong >= 4 && BinaryPrimitives.ReadUInt32LittleEndian(mem.AsSpan((int)atLong - 4)) == w.Mons.Count;
            }

            var player = RamPokemonDecoder.ChoosePlayerParty(windows, prof, IsTeamOrEmptyAt, IsSaveCopy);
            if (player is null) continue;

            state.PartyAddress = player.Address;
            state.PlayerId = RamPokemonDecoder.LikelyPlayerId(windows);

            if (prof.Generation == 3)
            {
                AnchorGen3Badges(state, mem, region.BaseAddress, windows, player, gen3Map);
            }
            else
            {
                var pidText = state.PlayerId ?? RamPokemonDecoder.TrainerOf(player.Mons[0]);
                var rec = RamPokemonDecoder.FindGen4TrainerRecord(mem, pidText);
                if (rec is not null)
                {
                    var wantId = RamPokemonDecoder.Gen4OtId(pidText);
                    var recordAddr = (uint)(region.BaseAddress + rec.Value.RecordOffset);
                    state.BadgeReadAsync = async innerCt =>
                    {
                        var record = await state.Client.ReadAsync(recordAddr, 0x20, innerCt);
                        if (record is null || record.Length < 0x20) return null;
                        if (BinaryPrimitives.ReadUInt32LittleEndian(record.AsSpan(0x10)) != wantId)
                        {
                            state.BadgeReadAsync = null;
                            state.PartyAddress = null;
                            return null;
                        }
                        return RamPokemonDecoder.Gen4RecordBadges(record);
                    };
                }
            }

            foreach (var mon in RamPokemonDecoder.FindBoxMons(mem, prof.Generation, gen3Map))
            {
                if (RamPokemonDecoder.TrainerOf(mon) == state.PlayerId)
                    state.Box[mon.GameKey] = mon;
            }
            return true;
        }
        return false;
    }

    private static void AnchorGen3Badges(
        LiveState state,
        byte[] mem,
        uint baseAddress,
        List<PartyWindow> windows,
        PartyWindow player,
        Dictionary<string, int>? gen3Map)
    {
        var spec = state.Profile?.BadgeFlags;
        if (spec is null) return;

        var at = (int)((long)player.Address - baseAddress);
        if (at >= 0 && at + RamPokemonDecoder.Gen3PartySize <= mem.Length &&
            spec.FlagsInSaveBlock1 is int flagsIn && spec.HasPokemonFlag is int probe)
        {
            var otId = BinaryPrimitives.ReadUInt32LittleEndian(mem.AsSpan(at + 4));
            var otName = mem.AsSpan(at + 0x14, 7);
            var blocks = RamPokemonDecoder.FindSaveBlocks(mem, baseAddress, otId, otName, spec);
            if (blocks is not null)
            {
                var flagsAt = (uint)(blocks.Value.SaveBlock1 + flagsIn);
                state.BadgeReadAsync = async innerCt =>
                {
                    var head = await state.Client.ReadAsync((uint)(blocks.Value.SaveBlock2 + 0x0a), 4, innerCt);
                    var flags = head is not null ? await state.Client.ReadAsync(flagsAt, 0x200, innerCt) : null;
                    var ok = head is not null && flags is not null &&
                             BinaryPrimitives.ReadUInt32LittleEndian(head) == otId &&
                             RamPokemonDecoder.FlagSet(flags, probe);
                    if (!ok)
                    {
                        if (head is not null)
                        {
                            state.BadgeReadAsync = null;
                            state.BadgeRetryAt = DateTimeOffset.MinValue;
                        }
                        state.Flags = null;
                        return null;
                    }
                    state.Flags = flags;
                    return Enumerable.Range(0, spec.Count).Select(i => RamPokemonDecoder.FlagSet(flags!, spec.FirstFlag + i)).ToArray();
                };
                return;
            }
        }

        if (RamPokemonDecoder.Gen3Badges(mem, baseAddress, windows, player, spec) is null) return;
        var playerKeys = player.Mons.Select(m => m.GameKey).ToHashSet(StringComparer.Ordinal);
        var copy = windows.FirstOrDefault(w =>
        {
            if (w.Address == player.Address) return false;
            var wAt = (long)w.Address - baseAddress;
            if (wAt < 4) return false;
            return BinaryPrimitives.ReadUInt32LittleEndian(mem.AsSpan((int)wAt - 4)) == w.Mons.Count &&
                   w.Mons.Any(m => playerKeys.Contains(m.GameKey));
        });
        if (copy is null) return;

        var copyAt = copy.Address;
        var flagsAddr = (uint)(copyAt + spec.FlagsFromParty);
        state.BadgeReadAsync = async innerCt =>
        {
            var head = await state.Client.ReadAsync(copyAt - 4, 4 + RamPokemonDecoder.Gen3PartySize, innerCt);
            var first = head is not null ? RamPokemonDecoder.DecodeGen3Mon(head.AsSpan(4), gen3Map) : null;
            var count = head is not null ? BinaryPrimitives.ReadUInt32LittleEndian(head) : 0u;
            if (head is null || first is null || count is < 1 or > 6 || RamPokemonDecoder.TrainerOf(first) != state.PlayerId)
            {
                if (head is not null)
                {
                    state.BadgeReadAsync = null;
                    state.BadgeRetryAt = DateTimeOffset.MinValue;
                }
                return null;
            }
            var flags = await state.Client.ReadAsync(flagsAddr, 0x200, innerCt);
            state.Flags = flags;
            if (flags is null) return null;
            return Enumerable.Range(0, spec.Count).Select(i => RamPokemonDecoder.FlagSet(flags, spec.FirstFlag + i)).ToArray();
        };
    }

    private static async Task AnchorGen3BadgesFreshAsync(LiveState state, List<GameMon> party, Dictionary<string, int>? gen3Map, CancellationToken ct)
    {
        var prof = state.Profile!;
        foreach (var region in prof.Regions)
        {
            var mem = await state.Client.ReadAsync(region.BaseAddress, region.Length, ct);
            if (mem is null) continue;
            var windows = RamPokemonDecoder.FindPartyWindows(mem, region.BaseAddress, 3, gen3Map);
            var player = windows.FirstOrDefault(w => w.Address == state.PartyAddress) ?? new PartyWindow(state.PartyAddress ?? 0, party);
            AnchorGen3Badges(state, mem, region.BaseAddress, windows, player, gen3Map);
            if (state.BadgeReadAsync is not null) return;
        }
    }

    private async Task ReadBoxSliceAsync(LiveState state, Dictionary<string, int>? gen3Map, CancellationToken ct)
    {
        var prof = state.Profile!;
        var regions = prof.Regions;
        var reg = regions[state.CursorRegion % regions.Length];
        var boxSlice = prof.Generation == 3 ? 0x10000 : 0x20000;
        var boxSize = prof.Generation == 3 ? RamPokemonDecoder.Gen3BoxSize : RamPokemonDecoder.Gen4BoxSize;
        var slice = Math.Min(boxSlice, reg.Length - state.CursorOffset);
        var extra = Math.Min(2 * boxSize, reg.Length - state.CursorOffset - slice);

        var mem = await state.Client.ReadAsync((uint)(reg.BaseAddress + state.CursorOffset), slice + extra, ct);
        if (mem is not null)
        {
            foreach (var mon in RamPokemonDecoder.FindBoxMons(mem, prof.Generation, gen3Map, slice))
            {
                if (RamPokemonDecoder.TrainerOf(mon) == state.PlayerId)
                    state.Box[mon.GameKey] = mon;
            }
        }

        state.CursorOffset += slice;
        if (state.CursorOffset >= reg.Length)
        {
            state.CursorRegion++;
            state.CursorOffset = 0;
        }
    }

    private async Task ReadFightGen3Async(string runId, LiveState state, Dictionary<string, int>? gen3Map, CancellationToken ct)
    {
        var prof = state.Profile!;
        var span = RamPokemonDecoder.BattleSpan(prof.Engine);
        if (span is null || state.PartyAddress is null || !uint.TryParse(state.PlayerId, System.Globalization.NumberStyles.HexNumber, null, out var playerId))
            return;

        var enemyAt = prof.PlayerPartyFirst ? (uint)(state.PartyAddress.Value + 600) : (uint)(state.PartyAddress.Value - 600);
        var enemy = await state.Client.ReadAsync(enemyAt, 600, ct);
        var own = enemy is not null ? await state.Client.ReadAsync(state.PartyAddress.Value, 600, ct) : null;
        if (enemy is null || own is null) return;

        List<uint> ExtractPids(byte[] buf)
        {
            var pids = new List<uint>();
            for (var i = 0; i < 6; i++)
            {
                var slice = buf.AsSpan(i * RamPokemonDecoder.Gen3PartySize, RamPokemonDecoder.Gen3PartySize);
                if (RamPokemonDecoder.DecodeGen3Mon(slice, gen3Map) is not null)
                    pids.Add(BinaryPrimitives.ReadUInt32LittleEndian(slice));
            }
            return pids;
        }

        var enemyPids = ExtractPids(enemy);
        BattleOpponent? opponent = null;
        if (enemyPids.Count > 0)
        {
            if (state.BattleAt is null && DateTimeOffset.UtcNow >= state.BattleRetryAt)
            {
                state.BattleRetryAt = DateTimeOffset.UtcNow.AddMilliseconds(BattleRetryMs);
                var ownPids = ExtractPids(own);
                foreach (var reg in prof.Regions)
                {
                    var mem = await state.Client.ReadAsync(reg.BaseAddress, reg.Length, ct);
                    if (mem is null) continue;
                    var at = RamPokemonDecoder.FindBattleMons(mem, reg.BaseAddress, enemyPids, ownPids);
                    if (at is not null)
                    {
                        state.BattleAt = at;
                        break;
                    }
                }
            }

            if (state.BattleAt is not null)
            {
                var battle = await state.Client.ReadAsync(state.BattleAt.Value, span.Value, ct);
                if (battle is not null)
                    opponent = RamPokemonDecoder.ReadOpponent(battle, prof.Engine, enemyPids, playerId, gen3Map);
            }
        }

        UpdateOpponent(runId, state, opponent);
    }

    private async Task ReadFightGen4Async(string runId, LiveState state, List<GameMon> party, CancellationToken ct)
    {
        if (string.IsNullOrEmpty(state.PlayerId) || state.PlayerId.Length != 8) return;
        var otId = RamPokemonDecoder.Gen4OtId(state.PlayerId);
        var pids = party.Select(m => uint.Parse(m.GameKey[..8], System.Globalization.NumberStyles.HexNumber)).ToList();
        BattleOpponent? opponent = null;

        if (state.BattleAt is uint battleAddr)
        {
            var battle = await state.Client.ReadAsync(battleAddr, RamPokemonDecoder.Gen4BattleSpan, ct);
            if (battle is not null)
            {
                var enemy = state.EnemyPartyAt is uint epAddr ? await ReadGen4PartyPidsAsync(state.Client, epAddr, ct) : null;
                opponent = RamPokemonDecoder.ReadGen4Opponent(battle, pids, otId, enemy);
                if (opponent is not null && (enemy is null || !enemy.Contains(opponent.Pid)) && state.EnemySearchedFor != opponent.Pid)
                {
                    state.EnemySearchedFor = opponent.Pid;
                    state.EnemyPartyAt = null;
                    var near = await state.Client.ReadAsync(battleAddr, Gen4EnemyPartyReach, ct);
                    if (near is not null)
                    {
                        var found = RamPokemonDecoder.FindPartyWindows(near, battleAddr, 4, null)
                            .FirstOrDefault(w => w.Mons.Any(m => uint.Parse(m.GameKey[..8], System.Globalization.NumberStyles.HexNumber) == opponent.Pid));
                        if (found is not null)
                        {
                            state.EnemyPartyAt = found.Address;
                            var epids = found.Mons.Select(m => uint.Parse(m.GameKey[..8], System.Globalization.NumberStyles.HexNumber)).ToList();
                            opponent = RamPokemonDecoder.ReadGen4Opponent(battle, pids, otId, epids);
                        }
                    }
                }
            }
        }

        if (opponent is null && DateTimeOffset.UtcNow >= state.BattleRetryAt)
        {
            state.BattleRetryAt = DateTimeOffset.UtcNow.AddMilliseconds(Gen4BattleRetryMs);
            var reg = state.Profile!.Regions[0];
            var pieces = (int)Math.Ceiling((double)reg.Length / Gen4BattlePiece);
            var hint = Math.Clamp((int)((Gen4BattleHint - reg.BaseAddress) / Gen4BattlePiece), 0, Math.Max(0, pieces - 1));
            var step = state.BattleScan++;
            var pieceIdx = step % 2 == 0 ? hint : (hint + 1 + (step >> 1)) % pieces;
            var from = pieceIdx * Gen4BattlePiece;
            var len = Math.Min(Gen4BattlePiece + 2 * RamPokemonDecoder.Gen4BattleMonSize, reg.Length - from);

            var mem = await state.Client.ReadAsync((uint)(reg.BaseAddress + from), len, ct);
            var at = mem is not null ? RamPokemonDecoder.FindGen4BattleMons(mem, (uint)(reg.BaseAddress + from), pids, otId) : null;
            if (at is not null && at != state.BattleAt)
            {
                state.BattleAt = at;
                state.EnemyPartyAt = null;
                state.EnemySearchedFor = null;
                state.BattleRetryAt = DateTimeOffset.MinValue;
            }
        }

        UpdateOpponent(runId, state, opponent);
    }

    private static async Task<List<uint>?> ReadGen4PartyPidsAsync(IMemoryClient client, uint address, CancellationToken ct)
    {
        var raw = await client.ReadAsync(address, RamPokemonDecoder.Gen4PartySize * 6, ct);
        if (raw is null) return null;
        var list = new List<uint>();
        for (var s = 0; s < 6; s++)
        {
            var mon = RamPokemonDecoder.DecodeGen4Mon(raw.AsSpan(s * RamPokemonDecoder.Gen4PartySize, RamPokemonDecoder.Gen4PartySize));
            if (mon is null) break;
            list.Add(uint.Parse(mon.GameKey[..8], System.Globalization.NumberStyles.HexNumber));
        }
        return list;
    }

    private void UpdateOpponent(string runId, LiveState state, BattleOpponent? opponent)
    {
        var changed = !Equals(state.Opponent, opponent);
        state.Opponent = opponent;
        _opponents[runId] = opponent;
        if (changed)
            watcher.Broadcast(runId, new { type = "opponent", opponent });
    }

    private sealed class LiveState(string target, IMemoryClient client)
    {
        public string Target { get; } = target;
        public IMemoryClient Client { get; } = client;
        public EmulatorProfile? Profile { get; set; }
        public string? GameCode { get; set; }
        public uint? PartyAddress { get; set; }
        public string? PlayerId { get; set; }
        public Func<CancellationToken, Task<bool[]?>>? BadgeReadAsync { get; set; }
        public byte[]? Flags { get; set; }
        public uint? BattleAt { get; set; }
        public DateTimeOffset BattleRetryAt { get; set; }
        public uint? EnemyPartyAt { get; set; }
        public uint? EnemySearchedFor { get; set; }
        public int BattleScan { get; set; }
        public DateTimeOffset BadgeRetryAt { get; set; }
        public Dictionary<string, GameMon> Box { get; } = new(StringComparer.Ordinal);
        public int CursorRegion { get; set; }
        public int CursorOffset { get; set; }
        public string? LastHash { get; set; }
        public int Failures { get; set; }
        public DateTimeOffset NextTryAt { get; set; }
        public bool Busy { get; set; }
        public DateTimeOffset? LastSeenAt { get; set; }
        public string? LastError { get; set; }
        public BattleOpponent? Opponent { get; set; }
    }
}
