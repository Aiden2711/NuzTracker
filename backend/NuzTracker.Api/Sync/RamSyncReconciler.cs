namespace NuzTracker.Api.Sync;

public sealed record KnownSyncEncounter(
    int RouteId,
    int PokemonId,
    int CurrentPokemonId,
    string? Nickname,
    string? GameKey,
    bool Alive
);

public sealed record ReconcileInput(
    List<GameMon> Party,
    List<GameMon> Box,
    bool[]? Badges,
    int[]? WonTrainers = null
);

public sealed class ReconcileContext
{
    public required List<KnownSyncEncounter> Encounters { get; init; }
    public required Dictionary<string, int[]> Locations { get; init; }
    public required List<int> RouteIds { get; init; }
    public required HashSet<int> StaticRouteIds { get; init; }
    public Dictionary<int, int> StaticPlaces { get; init; } = [];
    public int? StarterRouteId { get; init; }
    public required Func<int, HashSet<int>> RouteFamilies { get; init; }
    public required Func<int, int> FamilyOf { get; init; }
    public required Func<int, bool> InDex { get; init; }
    public required int?[] BadgeCaps { get; init; }
    public Dictionary<int, int> TrainerCaps { get; init; } = [];
    public required HashSet<int> DefeatedCapIds { get; init; }
    public required Func<int, string, bool> IsDefaultName { get; init; }
    public Dictionary<string, string> LastTakenNicknames { get; init; } = [];
    public required HashSet<string> OpenDeathKeys { get; init; }
    public required HashSet<string> OpenCatchKeys { get; init; }
    public HashSet<string> OpenBadgeKeys { get; init; } = [];
    public SyncPolicy Policy { get; init; } = new();
}

public abstract record SyncStep;
public sealed record CatchStep(int RouteId, string GameKey, int PokemonId, string? Nickname, bool Shiny) : SyncStep;
public sealed record ProposeCatchStep(string GameKey, int PokemonId, string? Nickname, bool Shiny, List<int> RouteIds) : SyncStep;
public sealed record LinkKeyStep(int RouteId, string GameKey) : SyncStep;
public sealed record EvolveStep(int RouteId, int PokemonId) : SyncStep;
public sealed record SetNicknameStep(int RouteId, string GameKey, string Nickname) : SyncStep;
public sealed record CapDefeatedStep(int LevelCapId) : SyncStep;
public sealed record ProposeBadgeStep(int LevelCapId, string GameKey) : SyncStep;
public sealed record ProposeDeathStep(int RouteId, string GameKey, int PokemonId) : SyncStep;
public sealed record DeathStep(int RouteId, string GameKey) : SyncStep;
public sealed record WithdrawStep(string ProposalKind, string GameKey) : SyncStep; // DEATH | CATCH | BADGE

public static class RamSyncReconciler
{
    private static readonly HashSet<string> ValidModes = ["auto", "propose", "off"];

    public static string BadgeKey(int levelCapId) => $"cap-{levelCapId}";

    public static SyncPolicy CleanPolicy(SyncPolicy? input) => new()
    {
        Catches = input is not null && ValidModes.Contains(input.Catches) ? input.Catches : "auto",
        Badges = input is not null && ValidModes.Contains(input.Badges) ? input.Badges : "auto",
        Deaths = input is not null && ValidModes.Contains(input.Deaths) ? input.Deaths : "propose"
    };

    public static bool IsStarterRoute(string? englishName)
    {
        var en = englishName ?? "";
        return string.Equals(en, "Starter", StringComparison.Ordinal) ||
               en.Contains("(Starter)", StringComparison.OrdinalIgnoreCase);
    }

    public static bool NamesPlace(string staticName, string routeName)
    {
        if (string.IsNullOrEmpty(routeName)) return false;
        var idx = 0;
        while ((idx = staticName.IndexOf(routeName, idx, StringComparison.Ordinal)) >= 0)
        {
            var afterIdx = idx + routeName.Length;
            if (afterIdx >= staticName.Length || !char.IsLetterOrDigit(staticName[afterIdx]))
                return true;
            idx++;
        }
        return false;
    }

    public static Dictionary<int, int> StaticPlacesOf(IEnumerable<(int Id, string Type, string? EnName)> routes)
    {
        var list = routes.ToList();
        var ordinary = list
            .Where(r => r.Type != "static" && !string.IsNullOrWhiteSpace(r.EnName))
            .OrderByDescending(r => r.EnName!.Length)
            .ToList();

        var map = new Dictionary<int, int>();
        foreach (var r in list)
        {
            if (r.Type != "static" || string.IsNullOrWhiteSpace(r.EnName)) continue;
            var hit = ordinary.FirstOrDefault(o => NamesPlace(r.EnName!, o.EnName!));
            if (hit != default) map[r.Id] = hit.Id;
        }
        return map;
    }

    private static string? NicknameOf(GameMon mon, ReconcileContext ctx)
    {
        if (string.IsNullOrEmpty(mon.Nickname)) return null;
        return ctx.IsDefaultName(mon.Species, mon.Nickname) ? null : mon.Nickname;
    }

    public static List<SyncStep> Reconcile(ReconcileInput input, ReconcileContext ctx)
    {
        var policy = CleanPolicy(ctx.Policy);
        var steps = new List<SyncStep>();

        void EnterCatch(int routeId, GameMon mon, string? nick)
        {
            if (policy.Catches == "auto")
                steps.Add(new CatchStep(routeId, mon.GameKey, mon.Species, nick, mon.Shiny));
            else if (!ctx.OpenCatchKeys.Contains(mon.GameKey))
                steps.Add(new ProposeCatchStep(mon.GameKey, mon.Species, nick, mon.Shiny, [routeId]));
        }

        var byKey = ctx.Encounters
            .Where(e => !string.IsNullOrEmpty(e.GameKey))
            .GroupBy(e => e.GameKey!, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.Ordinal);
        var usedRoutes = ctx.Encounters.Select(e => e.RouteId).ToHashSet();
        var runRoutes = ctx.RouteIds.ToHashSet();
        var linkedNow = new HashSet<int>();
        var seen = new HashSet<string>(StringComparer.Ordinal);

        IEnumerable<GameMon> pool = policy.Catches == "off" ? [] : input.Party.Concat(input.Box);
        foreach (var mon in pool)
        {
            if (mon.IsEgg || !seen.Add(mon.GameKey)) continue;
            var nickname = NicknameOf(mon, ctx);

            if (byKey.TryGetValue(mon.GameKey, out var known))
            {
                if (mon.Species != known.CurrentPokemonId && ctx.InDex(mon.Species))
                    steps.Add(new EvolveStep(known.RouteId, mon.Species));

                ctx.LastTakenNicknames.TryGetValue(mon.GameKey, out var lastTaken);
                if (!string.IsNullOrEmpty(nickname) &&
                    !string.Equals(nickname, known.Nickname, StringComparison.Ordinal) &&
                    (string.IsNullOrEmpty(known.Nickname) || string.Equals(known.Nickname, lastTaken, StringComparison.Ordinal)))
                {
                    steps.Add(new SetNicknameStep(known.RouteId, mon.GameKey, nickname));
                }
                continue;
            }

            var family = ctx.FamilyOf(mon.Species);
            var fromLocation = ctx.Locations.TryGetValue(mon.MetLocation.ToString(), out var mapped)
                ? mapped.Where(r => runRoutes.Contains(r)).ToList()
                : [];

            List<int> BySpecies(IEnumerable<int> routes) =>
                routes.Where(r => ctx.RouteFamilies(r).Contains(family)).ToList();

            var staticAll = BySpecies(ctx.RouteIds.Where(r => ctx.StaticRouteIds.Contains(r)));
            var staticHere = staticAll.Where(r => ctx.StaticPlaces.TryGetValue(r, out var place) && fromLocation.Contains(place)).ToList();
            var staticHit = staticAll.Count > 1 && staticHere.Count > 0 ? staticHere : staticAll;

            var candidates = fromLocation.Count > 0 && (BySpecies(fromLocation).Count > 0 || staticHit.Count == 0)
                ? fromLocation
                : staticHit.Count > 0
                    ? staticHit
                    : BySpecies(ctx.RouteIds);

            var unkeyed = ctx.Encounters.Where(e =>
                string.IsNullOrEmpty(e.GameKey) &&
                !linkedNow.Contains(e.RouteId) &&
                ctx.FamilyOf(e.CurrentPokemonId) == family &&
                (candidates.Count == 0 || candidates.Contains(e.RouteId))).ToList();

            if (unkeyed.Count == 1)
            {
                linkedNow.Add(unkeyed[0].RouteId);
                steps.Add(new LinkKeyStep(unkeyed[0].RouteId, mon.GameKey));
                continue;
            }

            var typedElsewhere = ctx.Encounters.Any(e =>
                string.IsNullOrEmpty(e.GameKey) &&
                !linkedNow.Contains(e.RouteId) &&
                ctx.FamilyOf(e.CurrentPokemonId) == family);

            if (ctx.Encounters.Count == 0 && ctx.StarterRouteId is int starterId && !usedRoutes.Contains(starterId))
            {
                usedRoutes.Add(starterId);
                EnterCatch(starterId, mon, nickname);
                continue;
            }

            var free = candidates.Where(r => !usedRoutes.Contains(r)).ToList();
            var preferred = free.Count > 1 ? BySpecies(free) : free;
            var pick = preferred.Count == 1 ? preferred : free.Count == 1 ? free : [];
            if (pick.Count == 1 && unkeyed.Count == 0 && !typedElsewhere)
            {
                usedRoutes.Add(pick[0]);
                EnterCatch(pick[0], mon, nickname);
            }
            else if (!ctx.OpenCatchKeys.Contains(mon.GameKey))
            {
                var proposedRoutes = (free.Count > 0 ? free : candidates).Take(20).ToList();
                steps.Add(new ProposeCatchStep(mon.GameKey, mon.Species, nickname, mon.Shiny, proposedRoutes));
            }
        }

        foreach (var openKey in ctx.OpenCatchKeys)
        {
            if (byKey.ContainsKey(openKey))
                steps.Add(new WithdrawStep("CATCH", openKey));
        }

        var wonCaps = new HashSet<int>();
        if (input.Badges is not null)
        {
            for (var i = 0; i < input.Badges.Length && i < ctx.BadgeCaps.Length; i++)
            {
                if (input.Badges[i] && ctx.BadgeCaps[i] is int capId)
                    wonCaps.Add(capId);
            }
        }
        if (input.WonTrainers is not null)
        {
            foreach (var trainerId in input.WonTrainers)
            {
                if (ctx.TrainerCaps.TryGetValue(trainerId, out var capId))
                    wonCaps.Add(capId);
            }
        }

        if (policy.Badges != "off")
        {
            foreach (var cap in wonCaps)
            {
                if (ctx.DefeatedCapIds.Contains(cap)) continue;
                var bKey = BadgeKey(cap);
                if (policy.Badges == "auto")
                    steps.Add(new CapDefeatedStep(cap));
                else if (!ctx.OpenBadgeKeys.Contains(bKey))
                    steps.Add(new ProposeBadgeStep(cap, bKey));
            }
        }

        foreach (var openKey in ctx.OpenBadgeKeys)
        {
            if (openKey.StartsWith("cap-", StringComparison.Ordinal) &&
                int.TryParse(openKey[4..], out var capId) &&
                ctx.DefeatedCapIds.Contains(capId))
            {
                steps.Add(new WithdrawStep("BADGE", openKey));
            }
        }

        var partyByKey = input.Party
            .GroupBy(m => m.GameKey, StringComparer.Ordinal)
            .ToDictionary(g => g.Key, g => g.First(), StringComparer.Ordinal);

        foreach (var mon in input.Party)
        {
            if (policy.Deaths == "off") continue;
            if (!byKey.TryGetValue(mon.GameKey, out var known) || !known.Alive) continue;
            if (mon.Hp != 0 || ctx.OpenDeathKeys.Contains(mon.GameKey)) continue;

            if (policy.Deaths == "auto")
                steps.Add(new DeathStep(known.RouteId, mon.GameKey));
            else
                steps.Add(new ProposeDeathStep(known.RouteId, mon.GameKey, known.CurrentPokemonId));
        }

        foreach (var openKey in ctx.OpenDeathKeys)
        {
            if (partyByKey.TryGetValue(openKey, out var mon) && mon.Hp is > 0)
                steps.Add(new WithdrawStep("DEATH", openKey));
        }

        return steps;
    }

    public static bool ApplySoloSyncSteps(Run run, List<SyncStep> steps, List<GameMon> party, LockstepDataService data)
    {
        var changed = false;
        var packId = data.ResolvePackId(run.GameVersion, run.PackId);
        var dexById = data.GetPokemonForPack(packId).ToDictionary(p => p.Id);
        var capsById = data.GetLevelCaps(packId).ToDictionary(c => c.Id);
        var dismissed = run.SyncConfig.DismissedSyncKeys.ToHashSet(StringComparer.Ordinal);

        foreach (var step in steps)
        {
            switch (step)
            {
                case CatchStep cs:
                {
                    var enc = run.Encounters.FirstOrDefault(e => e.LocationId == cs.RouteId);
                    if (enc is null || enc.Status != "Pending") break;
                    var sp = dexById.GetValueOrDefault(cs.PokemonId);
                    var spName = sp?.Names.GetValueOrDefault("en") ?? $"#{cs.PokemonId}";
                    var partyMon = party.FirstOrDefault(m => m.GameKey == cs.GameKey);
                    var mon = new TrackedPokemon
                    {
                        Fingerprint = cs.GameKey,
                        GameKey = cs.GameKey,
                        RouteId = cs.RouteId,
                        IsStatic = enc.RouteType == "static",
                        SpeciesId = cs.PokemonId,
                        SpeciesName = spName,
                        Nickname = cs.Nickname ?? "",
                        Level = partyMon?.Level ?? 1,
                        CurrentHp = partyMon?.Hp ?? 1,
                        MaxHp = Math.Max(partyMon?.Hp ?? 1, 1),
                        Status = partyMon is not null ? "Party" : "Boxed",
                        MetLocationId = cs.RouteId,
                        MetLocationName = enc.LocationName,
                        Types = sp?.Types.ToArray() ?? [],
                        IsShiny = cs.Shiny,
                        EvolutionLineKey = sp is not null ? $"line:{sp.FamilyId}" : $"sp:{cs.PokemonId}"
                    };
                    run.Pokemon.Add(mon);
                    enc.Status = cs.Shiny ? "Shiny" : enc.RouteType == "static" ? "Static" : "Caught";
                    enc.TrackedPokemonId = mon.Id;
                    enc.CaughtSpeciesId = mon.SpeciesId;
                    enc.CaughtSpeciesName = mon.SpeciesName;
                    enc.IsShiny = cs.Shiny;
                    enc.CaughtAt ??= DateTimeOffset.UtcNow;
                    if (!run.EncounterOrder.Contains(enc.LocationId)) run.EncounterOrder.Add(enc.LocationId);
                    if (!string.IsNullOrEmpty(cs.Nickname)) run.SyncConfig.LastTakenNicknames[cs.GameKey] = cs.Nickname;
                    SaveDiffEngine.AppendTimeline(run, "PokemonCaught", $"Caught {spName} on {enc.LocationName}.", mon, enc.LocationName);
                    changed = true;
                    break;
                }
                case ProposeCatchStep pc:
                {
                    if (dismissed.Contains(pc.GameKey)) break;
                    if (run.DiffEvents.Any(e => !e.IsResolved && e.EventType == "ProposeCatch" && e.SyncKey == pc.GameKey)) break;
                    var spName = dexById.GetValueOrDefault(pc.PokemonId)?.Names.GetValueOrDefault("en") ?? $"#{pc.PokemonId}";
                    var firstRoute = pc.RouteIds.Count > 0 ? run.Encounters.FirstOrDefault(e => e.LocationId == pc.RouteIds[0]) : null;
                    run.DiffEvents.Add(new DiffEvent
                    {
                        EventType = "ProposeCatch",
                        Message = $"Confirm catch: {spName}{(string.IsNullOrEmpty(pc.Nickname) ? "" : $" ({pc.Nickname})")}?",
                        SpeciesId = pc.PokemonId,
                        SpeciesName = spName,
                        Nickname = pc.Nickname ?? "",
                        LocationId = firstRoute?.LocationId,
                        LocationName = firstRoute?.LocationName,
                        CandidateRouteIds = pc.RouteIds,
                        SyncKey = pc.GameKey,
                        IsShiny = pc.Shiny,
                        RequiresAction = true
                    });
                    changed = true;
                    break;
                }
                case LinkKeyStep lk:
                {
                    var enc = run.Encounters.FirstOrDefault(e => e.LocationId == lk.RouteId);
                    var mon = enc?.TrackedPokemonId is not null ? run.Pokemon.FirstOrDefault(p => p.Id == enc.TrackedPokemonId) : null;
                    if (mon is not null && mon.GameKey != lk.GameKey)
                    {
                        mon.GameKey = lk.GameKey;
                        changed = true;
                    }
                    break;
                }
                case EvolveStep ev:
                {
                    var mon = run.Pokemon.FirstOrDefault(p => p.RouteId == ev.RouteId && p.Status is "Party" or "Boxed");
                    if (mon is not null && mon.SpeciesId != ev.PokemonId)
                    {
                        var prevName = mon.SpeciesName;
                        var sp = dexById.GetValueOrDefault(ev.PokemonId);
                        mon.SpeciesId = ev.PokemonId;
                        mon.SpeciesName = sp?.Names.GetValueOrDefault("en") ?? $"#{ev.PokemonId}";
                        if (sp is not null) mon.Types = sp.Types.ToArray();
                        var enc = run.Encounters.FirstOrDefault(e => e.TrackedPokemonId == mon.Id);
                        if (enc is not null)
                        {
                            enc.CaughtSpeciesId = mon.SpeciesId;
                            enc.CaughtSpeciesName = mon.SpeciesName;
                        }
                        SaveDiffEngine.AppendTimeline(run, "EvolutionDetected", $"{prevName} evolved into {mon.SpeciesName}!", mon);
                        changed = true;
                    }
                    break;
                }
                case SetNicknameStep sn:
                {
                    var mon = run.Pokemon.FirstOrDefault(p => p.GameKey == sn.GameKey);
                    if (mon is not null)
                    {
                        mon.Nickname = sn.Nickname;
                        run.SyncConfig.LastTakenNicknames[sn.GameKey] = sn.Nickname;
                        changed = true;
                    }
                    break;
                }
                case CapDefeatedStep cd:
                {
                    var bossId = $"ls-{cd.LevelCapId}";
                    if (!run.DefeatedBosses.Any(b => b.BossId == bossId))
                    {
                        SaveDiffEngine.MarkBossDefeatedInternal(run, bossId, data);
                        changed = true;
                    }
                    break;
                }
                case ProposeBadgeStep pb:
                {
                    if (dismissed.Contains(pb.GameKey)) break;
                    if (run.DiffEvents.Any(e => !e.IsResolved && e.EventType == "ProposeBadge" && e.SyncKey == pb.GameKey)) break;
                    var capName = capsById.TryGetValue(pb.LevelCapId, out var c) ? c.Names.GetValueOrDefault("en") ?? $"Boss #{pb.LevelCapId}" : $"Boss #{pb.LevelCapId}";
                    run.DiffEvents.Add(new DiffEvent
                    {
                        EventType = "ProposeBadge",
                        Message = $"Mark {capName} defeated?",
                        BossId = $"ls-{pb.LevelCapId}",
                        SyncKey = pb.GameKey,
                        RequiresAction = true
                    });
                    changed = true;
                    break;
                }
                case DeathStep ds:
                {
                    var mon = run.Pokemon.FirstOrDefault(p => p.GameKey == ds.GameKey);
                    if (mon is not null && mon.Status != "Dead")
                    {
                        SaveDiffEngine.MarkPokemonDead(run, mon, "Fainted in game (auto-sync)", mon.MetLocationName, data);
                        changed = true;
                    }
                    break;
                }
                case ProposeDeathStep pd:
                {
                    if (dismissed.Contains(pd.GameKey)) break;
                    var mon = run.Pokemon.FirstOrDefault(p => p.GameKey == pd.GameKey);
                    if (mon is null || mon.Status == "Dead") break;
                    if (run.DiffEvents.Any(e => !e.IsResolved && e.EventType == "FaintDetected" && e.PokemonId == mon.Id)) break;
                    run.DiffEvents.Add(new DiffEvent
                    {
                        EventType = "FaintDetected",
                        Message = $"{(string.IsNullOrWhiteSpace(mon.Nickname) ? mon.SpeciesName : $"{mon.Nickname} ({mon.SpeciesName})")} is at 0 HP!",
                        PokemonId = mon.Id,
                        SpeciesName = mon.SpeciesName,
                        Nickname = mon.Nickname,
                        SyncKey = pd.GameKey,
                        RequiresAction = true
                    });
                    changed = true;
                    break;
                }
                case WithdrawStep ws:
                {
                    foreach (var ev in run.DiffEvents.Where(e => !e.IsResolved && e.SyncKey == ws.GameKey))
                    {
                        if ((ws.ProposalKind == "DEATH" && ev.EventType == "FaintDetected") ||
                            (ws.ProposalKind == "CATCH" && ev.EventType == "ProposeCatch") ||
                            (ws.ProposalKind == "BADGE" && ev.EventType == "ProposeBadge"))
                        {
                            ev.IsResolved = true;
                            ev.RequiresAction = false;
                            changed = true;
                        }
                    }
                    break;
                }
            }
        }

        // Sync live Party/Boxed status & HP/Level when game party shares at least one known mon of this run
        if (run.SyncConfig.Policy.Catches != "off" && party.Count > 0)
        {
            var partyMap = party.GroupBy(m => m.GameKey).ToDictionary(g => g.Key, g => g.First());
            if (run.Pokemon.Any(p => p.GameKey is not null && partyMap.ContainsKey(p.GameKey)))
            {
                foreach (var mon in run.Pokemon)
                {
                    if (mon.GameKey is null || mon.Status is "Dead" or "Released") continue;
                    if (partyMap.TryGetValue(mon.GameKey, out var liveMon))
                    {
                        if (mon.Status != "Party") { mon.Status = "Party"; changed = true; }
                        if (liveMon.Level is int lv && lv > 0 && mon.Level != lv) { mon.Level = lv; changed = true; }
                        if (liveMon.Hp is int hp && mon.CurrentHp != hp) { mon.CurrentHp = hp; changed = true; }
                    }
                    else if (mon.Status == "Party")
                    {
                        mon.Status = "Boxed";
                        changed = true;
                    }
                }
            }
        }

        return changed;
    }
}
