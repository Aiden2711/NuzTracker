using System.Text.Json;
using NuzTracker.Api.Sync;

namespace NuzTracker.Api;

public static class Program
{
    public static void Main(string[] args)
    {
        var app = BuildApp(args);
        app.Run();
    }

    public static WebApplication BuildApp(
        string[] args,
        RunStore? customStore = null,
        LockstepDataService? customLockstep = null,
        SpriteCacheService? customSprites = null,
        string? listenUrl = null,
        bool enableSync = true)
    {
        var builder = WebApplication.CreateBuilder(args);
        builder.WebHost.UseUrls(listenUrl ?? "http://localhost:5178");

        builder.Services.ConfigureHttpJsonOptions(o =>
        {
            o.SerializerOptions.PropertyNamingPolicy = JsonNamingPolicy.CamelCase;
        });
        builder.Services.AddCors(o => o.AddDefaultPolicy(p => p.AllowAnyOrigin().AllowAnyMethod().AllowAnyHeader()));

        var store = customStore ?? new RunStore();
        var lockstepData = customLockstep ?? new LockstepDataService();
        var spriteCache = customSprites ?? new SpriteCacheService();
        var gameData = new GameData(lockstep: lockstepData);
        var watcher = new SaveWatcher(store, gameData, lockstepData);
        var luaBridge = new LuaBridgeServer();
        var syncService = new EmulatorSyncService(store, lockstepData, watcher, luaBridge);
        watcher.RestoreActiveWatchers();

        builder.Services.AddSingleton(store);
        builder.Services.AddSingleton(lockstepData);
        builder.Services.AddSingleton(spriteCache);
        builder.Services.AddSingleton(gameData);
        builder.Services.AddSingleton(watcher);
        builder.Services.AddSingleton(luaBridge);
        builder.Services.AddSingleton(syncService);
        if (enableSync)
            builder.Services.AddHostedService(sp => sp.GetRequiredService<EmulatorSyncService>());

        var app = builder.Build();
        app.UseCors();

        var jsonOpts = new JsonSerializerOptions(JsonSerializerDefaults.Web);

        GamePack? ResolveRunPack(Run run, string? fallbackVersion = null) =>
            gameData.GetPack(!string.IsNullOrWhiteSpace(run.PackId) ? run.PackId : fallbackVersion ?? run.GameVersion);

        Run SaveAndBroadcast(Run run, string eventType = "update")
        {
            var saved = store.Save(run);
            watcher.Broadcast(saved.Id, new { type = eventType, run = saved });
            return saved;
        }

        // Health & Packs
        app.MapGet("/api/health", () => Results.Ok(new { status = "ok" }));
        app.MapGet("/api/games", () => Results.Ok(gameData.AllPacks));

        app.MapGet("/api/packs", () => Results.Ok(lockstepData.ListPacks()));

        app.MapGet("/api/packs/{packId}", (string packId) =>
        {
            var info = lockstepData.GetGameInfo(packId);
            if (info is null) return Results.NotFound();
            var routes = lockstepData.GetRoutes(packId);
            var levelCaps = lockstepData.GetLevelCaps(packId);
            var encounters = lockstepData.GetEncounters(packId);
            var trainers = lockstepData.GetTrainers(packId);
            return Results.Ok(new
            {
                game = info,
                routes,
                levelCaps,
                hasEncounters = encounters.Count > 0,
                hasTrainers = trainers.Count > 0
            });
        });

        app.MapPost("/api/packs/custom", (JsonElement bundle) =>
        {
            var (issues, savedPackId) = lockstepData.ValidateAndSaveCustomPack(bundle);
            if (savedPackId is null)
                return Results.BadRequest(new { issues });
            return Results.Ok(new { packId = savedPackId, issues });
        });

        app.MapGet("/api/packs/custom/{packId}", (string packId) =>
            lockstepData.ReadCustomPackBundle(packId) is { } bundle ? Results.Ok(bundle) : Results.NotFound());

        app.MapDelete("/api/packs/custom/{packId}", (string packId) =>
            lockstepData.DeleteCustomPack(packId) ? Results.NoContent() : Results.NotFound());

        // Reference & Offline Sprites
        app.MapGet("/api/reference/bundle", (string? packId, string? lang) =>
        {
            var pid = string.IsNullOrWhiteSpace(packId) ? LockstepDataService.DefaultPackId : packId;
            return Results.Ok(lockstepData.GetReferenceBundle(pid, lang ?? "en"));
        });

        app.MapGet("/api/reference/tm-catalog", (string packId, string? tutorPackId) =>
            Results.Ok(lockstepData.GetTmCatalog(packId, tutorPackId)));

        app.MapGet("/api/reference/tm-compat", (string? packId, string move, string? runId, string? tutorPackId) =>
        {
            var pid = string.IsNullOrWhiteSpace(packId) ? LockstepDataService.DefaultPackId : packId;
            var run = !string.IsNullOrWhiteSpace(runId) ? store.Get(runId) : null;
            var table = lockstepData.GetTmCatalog(pid, tutorPackId);
            table.TryGetValue(move, out var entry);
            var learners = run is not null ? LockstepDataService.QueryTmLearners(entry, run.Pokemon) : [];
            return Results.Ok(new { entry, learners });
        });

        app.MapGet("/api/sprites/{**path}", async (string path, string? packId, CancellationToken ct) =>
        {
            var clean = path.Trim('/').Replace('\\', '/');
            var parts = clean.Split('/', StringSplitOptions.RemoveEmptyEntries);
            byte[]? bytes = null;

            if (parts.Length >= 2 && parts[0] == "balls")
            {
                var ballId = parts[^1].EndsWith(".png", StringComparison.OrdinalIgnoreCase) ? parts[^1][..^4] : parts[^1];
                bytes = await spriteCache.GetBallSpriteAsync(ballId, ct);
            }
            else if (parts.Length >= 3 && parts[0] == "fusion")
            {
                var file = parts[^1].EndsWith(".png", StringComparison.OrdinalIgnoreCase) ? parts[^1][..^4] : parts[^1];
                var segs = file.Split('.');
                if (segs.Length == 2 && int.TryParse(segs[0], out var h) && int.TryParse(segs[1], out var b))
                    bytes = await spriteCache.GetFusionSpriteAsync(h, b, lockstepData, packId ?? "infinite-fusion-classic", ct);
            }
            else if (parts.Length >= 2 && parts[0] == "pokemon")
            {
                var file = parts[^1].EndsWith(".png", StringComparison.OrdinalIgnoreCase) ? parts[^1][..^4] : parts[^1];
                if (int.TryParse(file, out var speciesId))
                {
                    var shiny = parts.Contains("shiny", StringComparer.OrdinalIgnoreCase);
                    string? spriteSet = parts.Length switch
                    {
                        2 => null,
                        3 => shiny ? null : parts[1],
                        _ => parts[1]
                    };
                    bytes = await spriteCache.GetPokemonSpriteAsync(speciesId, spriteSet, shiny, ct);
                }
            }

            if (bytes is null) return Results.NotFound();
            return Results.File(bytes, "image/png");
        });

        // Pokédex Reference Data
        app.MapGet("/api/pokedex/natures", () => Results.Ok(PokedexService.GetAllNatures()));
        app.MapGet("/api/pokedex/species", (string? version, string? q) =>
            Results.Ok(PokedexService.ListSpecies(version, q)));
        app.MapGet("/api/pokedex/species/{speciesId:int}", (int speciesId, string? version, string? levelUpVersion, string? tmVersion, byte form = 0) =>
            speciesId is >= 1 and <= ushort.MaxValue && PokedexService.GetSpeciesDetail((ushort)speciesId, form, version, levelUpVersion, tmVersion) is { } detail
                ? Results.Ok(detail)
                : Results.NotFound());
        app.MapGet("/api/pokedex/encounters", (string? version, int locationId) =>
            Results.Ok(EncounterTableService.GetRouteEncounters(version, locationId)));

        // Runs CRUD
        app.MapGet("/api/runs", () => Results.Ok(store.List()));

        app.MapPost("/api/runs", (CreateRunRequest req) =>
        {
            var packId = !string.IsNullOrWhiteSpace(req.PackId)
                ? req.PackId
                : lockstepData.ResolvePackId(req.GameVersion);
            var gameInfo = lockstepData.GetGameInfo(packId);
            var gameVer = !string.IsNullOrWhiteSpace(req.GameVersion)
                ? req.GameVersion
                : gameInfo is not null ? LockstepDataService.InferGameVersionFromPack(gameInfo) : "E";
            var pack = gameData.GetPack(!string.IsNullOrWhiteSpace(req.PackId) ? packId : gameVer);

            var run = new Run
            {
                Name = string.IsNullOrWhiteSpace(req.Name) ? "New Nuzlocke" : req.Name.Trim(),
                PackId = packId,
                GameVersion = gameVer,
                GameTitle = gameInfo?.Names.GetValueOrDefault("en") ?? pack?.Title ?? $"Pokémon {gameVer}",
                Generation = gameInfo?.Generation ?? pack?.Generation ?? req.Generation,
                IsRandomized = req.IsRandomized,
                FreeTeamMode = req.FreeTeamMode,
                HouseRulesMarkdown = req.HouseRulesMarkdown ?? "",
                Ruleset = req.Ruleset ?? new Ruleset(),
                Overlay = req.Overlay ?? new OverlayConfig()
            };
            SoloGameplayService.SeedEncountersFromLockstep(run, lockstepData, packId);
            SaveDiffEngine.AppendTimeline(run, "RunCreated", $"Started {run.Name} ({run.GameTitle}).");
            return Results.Created($"/api/runs/{run.Id}", store.Save(run));
        });

        app.MapGet("/api/runs/{id}", (string id) =>
            store.Get(id) is { } run ? Results.Ok(run) : Results.NotFound());

        app.MapPut("/api/runs/{id}", (string id, UpdateRunRequest req) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            if (req.Name is not null) run.Name = req.Name.Trim();
            if (req.Ruleset is not null) run.Ruleset = req.Ruleset;
            if (req.IsRandomized.HasValue) run.IsRandomized = req.IsRandomized.Value;
            if (req.FreeTeamMode.HasValue) run.FreeTeamMode = req.FreeTeamMode.Value;
            if (req.HouseRulesMarkdown is not null) run.HouseRulesMarkdown = req.HouseRulesMarkdown;
            if (req.HiddenRouteIds is not null) run.HiddenRouteIds = req.HiddenRouteIds;
            if (req.EncounterOrder is not null) run.EncounterOrder = req.EncounterOrder;
            if (req.Overlay is not null) run.Overlay = req.Overlay;
            if (!string.IsNullOrWhiteSpace(req.PackId) && lockstepData.GetGameInfo(req.PackId) is { } newInfo)
            {
                run.PackId = req.PackId;
                run.GameTitle = newInfo.Names.GetValueOrDefault("en") ?? run.GameTitle;
                run.Generation = newInfo.Generation;
                if (run.Encounters.Count == 0) SoloGameplayService.SeedEncountersFromLockstep(run, lockstepData, req.PackId);
            }
            return Results.Ok(SaveAndBroadcast(run));
        });

        app.MapDelete("/api/runs/{id}", (string id) =>
        {
            watcher.StopWatching(id);
            return store.Delete(id) ? Results.NoContent() : Results.NotFound();
        });

        // Presets & Full Backup
        app.MapGet("/api/rule-presets", () => Results.Ok(store.ListPresets()));

        app.MapPost("/api/rule-presets", (RulePresetRequest req) =>
        {
            if (string.IsNullOrWhiteSpace(req.Name))
                return Results.BadRequest(new { error = "Preset name is required." });
            var preset = new RulePreset
            {
                Id = string.IsNullOrWhiteSpace(req.Id) ? Guid.NewGuid().ToString("N")[..12] : req.Id,
                Name = req.Name.Trim(),
                Ruleset = req.Ruleset ?? new Ruleset(),
                HouseRulesMarkdown = req.HouseRulesMarkdown ?? ""
            };
            return Results.Ok(store.SavePreset(preset));
        });

        app.MapDelete("/api/rule-presets/{id}", (string id) =>
            store.DeletePreset(id) ? Results.NoContent() : Results.NotFound());

        app.MapGet("/api/backup/export", () => Results.Ok(new
        {
            version = 1,
            exportedAt = DateTimeOffset.UtcNow,
            runs = store.List(),
            presets = store.ListPresets()
        }));

        app.MapPost("/api/backup/import", (BackupImportRequest req) =>
        {
            var importedRuns = 0;
            var importedPresets = 0;
            if (req.Runs is not null)
            {
                foreach (var r in req.Runs)
                {
                    if (string.IsNullOrWhiteSpace(r.Id)) r.Id = Guid.NewGuid().ToString("N")[..12];
                    if (string.IsNullOrWhiteSpace(r.WatchedSavePath) || !File.Exists(r.WatchedSavePath))
                        r.WatchedSavePath = null;
                    store.Save(r, replaceBossNotes: true);
                    importedRuns++;
                }
            }
            if (req.Presets is not null)
            {
                foreach (var p in req.Presets)
                {
                    if (string.IsNullOrWhiteSpace(p.Id)) p.Id = Guid.NewGuid().ToString("N")[..12];
                    store.SavePreset(p);
                    importedPresets++;
                }
            }
            return Results.Ok(new { importedRuns, importedPresets });
        });

        // JSON Backup Import / Export per Run
        app.MapGet("/api/runs/{id}/export-json", (string id) =>
            store.Get(id) is { } run ? Results.Ok(run) : Results.NotFound());

        app.MapPost("/api/runs/import-json", (Run run) =>
        {
            run.Id = Guid.NewGuid().ToString("N")[..12];
            run.WatchedSavePath = null;
            return Results.Created($"/api/runs/{run.Id}", store.Save(run));
        });

        // Save File Import
        app.MapPost("/api/runs/{id}/import-save", async (string id, HttpRequest req) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            if (!req.HasFormContentType || req.Form.Files.Count == 0)
                return Results.BadRequest(new { error = "No save file uploaded." });

            var file = req.Form.Files[0];
            using var ms = new MemoryStream();
            await file.CopyToAsync(ms);

            try
            {
                var parsed = SaveParser.Parse(ms.ToArray(), file.FileName);
                var pack = ResolveRunPack(run, parsed.GameVersion);
                var events = SaveDiffEngine.ApplySnapshot(run, parsed, pack, lockstepData);
                store.Save(run);
                watcher.Broadcast(run.Id, new { type = "sync", run, events });
                return Results.Ok(new { run, events });
            }
            catch (InvalidDataException ex)
            {
                return Results.BadRequest(new { error = ex.Message });
            }
        });

        app.MapPost("/api/runs/from-save", async (HttpRequest req) =>
        {
            if (!req.HasFormContentType || req.Form.Files.Count == 0)
                return Results.BadRequest(new { error = "No save file uploaded." });

            var file = req.Form.Files[0];
            using var ms = new MemoryStream();
            await file.CopyToAsync(ms);

            try
            {
                var parsed = SaveParser.Parse(ms.ToArray(), file.FileName);
                var packId = lockstepData.ResolvePackId(parsed.GameVersion);
                var pack = gameData.GetPack(packId) ?? gameData.GetPack(parsed.GameVersion);
                var run = new Run
                {
                    Name = $"{(string.IsNullOrWhiteSpace(parsed.TrainerName) ? "Trainer" : parsed.TrainerName)}'s {pack?.Title ?? parsed.GameTitle}",
                    PackId = packId,
                    GameVersion = parsed.GameVersion,
                    GameTitle = pack?.Title ?? parsed.GameTitle,
                    Generation = parsed.Generation
                };
                SaveDiffEngine.ApplySnapshot(run, parsed, pack, lockstepData);
                return Results.Created($"/api/runs/{run.Id}", store.Save(run));
            }
            catch (InvalidDataException ex)
            {
                return Results.BadRequest(new { error = ex.Message });
            }
        });

        // Live Watcher & SSE
        app.MapPost("/api/runs/{id}/watch", (string id, WatchRequest req) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();

            if (string.IsNullOrWhiteSpace(req.Path))
            {
                watcher.StopWatching(id);
                run.WatchedSavePath = null;
                return Results.Ok(SaveAndBroadcast(run));
            }

            if (!watcher.StartWatching(id, req.Path))
                return Results.BadRequest(new { error = $"Path not found: {req.Path}" });

            run.WatchedSavePath = req.Path;
            return Results.Ok(SaveAndBroadcast(run));
        });

        app.MapGet("/api/runs/{id}/events", async (string id, HttpContext ctx, CancellationToken ct) =>
        {
            ctx.Response.Headers.CacheControl = "no-cache";
            ctx.Response.Headers.Connection = "keep-alive";
            ctx.Response.ContentType = "text/event-stream";

            var reader = watcher.Subscribe(id);
            try
            {
                await ctx.Response.WriteAsync($"data: {JsonSerializer.Serialize(new { type = "connected" }, jsonOpts)}\n\n", ct);
                await ctx.Response.Body.FlushAsync(ct);

                await foreach (var msg in reader.ReadAllAsync(ct))
                {
                    await ctx.Response.WriteAsync($"data: {msg}\n\n", ct);
                    await ctx.Response.Body.FlushAsync(ct);
                }
            }
            catch (OperationCanceledException) { }
            finally
            {
                watcher.Unsubscribe(id, reader);
            }
        });

        // Diff Resolution & Manual Overrides
        app.MapPost("/api/runs/{id}/diff-events/{eventId}/resolve", (string id, string eventId, ResolveEventRequest req) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            if (!SaveDiffEngine.ResolveEvent(run, eventId, req.Action, req.DeathCause, req.DeathLocation, req.RouteId, req.BossId, lockstepData))
                return Results.NotFound();
            return Results.Ok(SaveAndBroadcast(run));
        });

        app.MapPut("/api/runs/{id}/encounters/{locationId:int}", (string id, int locationId, UpdateEncounterRequest req) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            var enc = run.Encounters.FirstOrDefault(e => e.LocationId == locationId);
            if (enc is null) return Results.NotFound();
            if (req.Status is not null) enc.Status = req.Status;
            if (req.Notes is not null) enc.Notes = req.Notes;
            return Results.Ok(SaveAndBroadcast(run));
        });

        app.MapPost("/api/runs/{id}/encounters/{locationId:int}/catch", (string id, int locationId, ManualCatchRequest req) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            var enc = run.Encounters.FirstOrDefault(e => e.LocationId == locationId);
            if (enc is null) return Results.NotFound();

            var packId = lockstepData.ResolvePackId(run.GameVersion, run.PackId);
            var sp = req.SpeciesId.HasValue ? lockstepData.GetPokemonByIdForPack(packId, req.SpeciesId.Value) : null;
            var body = req.FusionBodySpeciesId.HasValue ? lockstepData.GetPokemonByIdForPack(packId, req.FusionBodySpeciesId.Value) : null;
            var status = string.IsNullOrWhiteSpace(req.Status)
                ? (req.IsShiny ? "Shiny" : enc.RouteType == "static" ? "Static" : "Caught")
                : req.Status.Trim();

            enc.Status = status;
            if (req.Notes is not null) enc.Notes = req.Notes;
            enc.IsShiny = req.IsShiny || status == "Shiny";
            enc.CaughtAt = req.CaughtAt ?? enc.CaughtAt ?? DateTimeOffset.UtcNow;

            if (!run.EncounterOrder.Contains(locationId))
                run.EncounterOrder.Add(locationId);

            if (status is "Caught" or "Shiny" or "Gift" or "Static" && req.SpeciesId is int sid)
            {
                var spName = sp?.Names.GetValueOrDefault("en") ?? req.SpeciesName ?? $"#{sid}";
                var bodyName = body?.Names.GetValueOrDefault("en") ?? req.FusionBodySpeciesName;
                enc.CaughtSpeciesId = sid;
                enc.CaughtSpeciesName = spName;
                enc.FusionBodySpeciesId = req.FusionBodySpeciesId;

                var existingMon = enc.TrackedPokemonId is not null
                    ? run.Pokemon.FirstOrDefault(p => p.Id == enc.TrackedPokemonId)
                    : null;

                var types = sp is not null && body is not null
                    ? SoloGameplayService.ComputeFusionTypes(sp, body)
                    : sp?.Types.Select(SoloGameplayService.CapitalizeType).ToArray() ?? existingMon?.Types ?? [];

                if (existingMon is null)
                {
                    var partyCount = run.Pokemon.Count(p => p.Status == "Party");
                    var wantParty = req.AddToParty ?? (partyCount < 6);
                    var mon = new TrackedPokemon
                    {
                        Fingerprint = $"man-{sid}-{Guid.NewGuid():N}"[..16],
                        RouteId = locationId,
                        IsStatic = enc.RouteType == "static",
                        SpeciesId = sid,
                        SpeciesName = spName,
                        Nickname = req.Nickname ?? "",
                        Level = req.Level ?? 5,
                        CurrentHp = req.Level ?? 20,
                        MaxHp = req.Level ?? 20,
                        Status = wantParty ? "Party" : "Boxed",
                        MetLocationId = locationId,
                        MetLocationName = enc.LocationName,
                        Types = types,
                        IsShiny = enc.IsShiny,
                        Ball = string.IsNullOrWhiteSpace(req.Ball) ? "Poké Ball" : req.Ball!,
                        EvolutionLineKey = sp is not null ? $"line:{sp.FamilyId}" : $"sp:{sid}",
                        FusionBodySpeciesId = req.FusionBodySpeciesId,
                        FusionBodySpeciesName = bodyName
                    };
                    run.Pokemon.Add(mon);
                    enc.TrackedPokemonId = mon.Id;
                    SaveDiffEngine.AppendTimeline(run, "PokemonCaught", $"Caught {spName} on {enc.LocationName}.", mon, enc.LocationName);
                }
                else
                {
                    existingMon.SpeciesId = sid;
                    existingMon.SpeciesName = spName;
                    existingMon.Nickname = req.Nickname ?? existingMon.Nickname;
                    if (req.Level.HasValue) existingMon.Level = req.Level.Value;
                    existingMon.IsShiny = enc.IsShiny;
                    if (!string.IsNullOrWhiteSpace(req.Ball)) existingMon.Ball = req.Ball!;
                    existingMon.FusionBodySpeciesId = req.FusionBodySpeciesId;
                    existingMon.FusionBodySpeciesName = bodyName;
                    existingMon.Types = types;
                }
            }
            else if (status is "Missed" or "Fled" or "Killed")
            {
                if (req.SpeciesId is int mSid)
                {
                    enc.CaughtSpeciesId = mSid;
                    enc.CaughtSpeciesName = sp?.Names.GetValueOrDefault("en") ?? req.SpeciesName ?? $"#{mSid}";
                }
                SaveDiffEngine.AppendTimeline(run, "EncounterMissed", $"Encounter at {enc.LocationName}: {status}.", locationName: enc.LocationName);
            }

            return Results.Ok(SaveAndBroadcast(run));
        });

        app.MapDelete("/api/runs/{id}/encounters/{locationId:int}/catch", (string id, int locationId) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            var enc = run.Encounters.FirstOrDefault(e => e.LocationId == locationId);
            if (enc is null) return Results.NotFound();

            if (enc.TrackedPokemonId is not null)
            {
                run.Pokemon.RemoveAll(p => p.Id == enc.TrackedPokemonId);
                run.DeadOrder.Remove(enc.TrackedPokemonId);
            }
            enc.Status = "Pending";
            enc.TrackedPokemonId = null;
            enc.CaughtSpeciesId = null;
            enc.CaughtSpeciesName = null;
            enc.FusionBodySpeciesId = null;
            enc.IsShiny = false;
            enc.CaughtAt = null;
            run.EncounterOrder.Remove(locationId);
            return Results.Ok(SaveAndBroadcast(run));
        });

        app.MapPost("/api/runs/{id}/trainers/{trainerKey}/toggle", (string id, string trainerKey) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            if (!run.BeatenTrainers.Remove(trainerKey))
                run.BeatenTrainers.Add(trainerKey);
            return Results.Ok(SaveAndBroadcast(run));
        });

        app.MapPut("/api/runs/{id}/pokemon/{pokemonId}", (string id, string pokemonId, UpdatePokemonRequest req) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            var mon = run.Pokemon.FirstOrDefault(p => p.Id == pokemonId);
            if (mon is null) return Results.NotFound();
            if (req.Status is not null)
            {
                if (req.Status == "Dead")
                {
                    SaveDiffEngine.MarkPokemonDead(run, mon, req.DeathCause, req.DeathLocation, lockstepData);
                }
                else
                {
                    mon.Status = req.Status;
                    mon.DiedAt = null;
                    mon.DeathCause = null;
                    mon.DeathLocation = null;
                    mon.DeathNextBossCapId = null;
                    mon.DeathNextBossName = null;
                    run.DeadOrder.Remove(mon.Id);
                }
            }
            if (req.DeathCause is not null && mon.Status == "Dead") mon.DeathCause = req.DeathCause;
            if (req.DeathLocation is not null && mon.Status == "Dead") mon.DeathLocation = req.DeathLocation;
            if (req.Nickname is not null) mon.Nickname = req.Nickname;
            if (req.Level.HasValue) mon.Level = req.Level.Value;
            if (req.CurrentHp.HasValue) mon.CurrentHp = req.CurrentHp.Value;
            if (req.MaxHp.HasValue) mon.MaxHp = req.MaxHp.Value;
            if (req.HeldItem is not null) mon.HeldItem = req.HeldItem == "" ? null : req.HeldItem;
            if (req.Moves is not null) mon.Moves = req.Moves;
            if (req.Ability is not null) mon.Ability = req.Ability;
            if (req.Nature is not null) mon.Nature = req.Nature;
            return Results.Ok(SaveAndBroadcast(run));
        });

        app.MapPost("/api/runs/{id}/pokemon/manual", (string id, ManualPokemonRequest req) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            var packId = lockstepData.ResolvePackId(run.GameVersion, run.PackId);
            var sp = lockstepData.GetPokemonByIdForPack(packId, req.SpeciesId);
            var body = req.FusionBodySpeciesId.HasValue ? lockstepData.GetPokemonByIdForPack(packId, req.FusionBodySpeciesId.Value) : null;
            var spName = sp?.Names.GetValueOrDefault("en") ?? req.SpeciesName ?? $"#{req.SpeciesId}";
            var types = sp is not null && body is not null
                ? SoloGameplayService.ComputeFusionTypes(sp, body)
                : sp?.Types.Select(SoloGameplayService.CapitalizeType).ToArray() ?? [];

            var mon = new TrackedPokemon
            {
                Fingerprint = $"free-{req.SpeciesId}-{Guid.NewGuid():N}"[..16],
                SpeciesId = req.SpeciesId,
                SpeciesName = spName,
                Nickname = req.Nickname ?? "",
                Level = req.Level ?? 5,
                CurrentHp = req.Level ?? 20,
                MaxHp = req.Level ?? 20,
                Status = string.IsNullOrWhiteSpace(req.Status) ? (run.Pokemon.Count(p => p.Status == "Party") < 6 ? "Party" : "Boxed") : req.Status!,
                MetLocationName = req.MetLocationName ?? "Manual Entry",
                Types = types,
                IsShiny = req.IsShiny,
                Ball = string.IsNullOrWhiteSpace(req.Ball) ? "Poké Ball" : req.Ball!,
                EvolutionLineKey = sp is not null ? $"line:{sp.FamilyId}" : $"sp:{req.SpeciesId}",
                FusionBodySpeciesId = req.FusionBodySpeciesId,
                FusionBodySpeciesName = body?.Names.GetValueOrDefault("en") ?? req.FusionBodySpeciesName
            };
            run.Pokemon.Add(mon);
            SaveDiffEngine.AppendTimeline(run, "PokemonAdded", $"Added {spName} ({mon.Status}).", mon);
            return Results.Ok(SaveAndBroadcast(run));
        });

        app.MapPost("/api/runs/{id}/pokemon/{pokemonId}/evolve", (string id, string pokemonId, EvolvePokemonRequest req) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            var mon = run.Pokemon.FirstOrDefault(p => p.Id == pokemonId);
            if (mon is null) return Results.NotFound();

            var packId = lockstepData.ResolvePackId(run.GameVersion, run.PackId);
            var target = lockstepData.GetPokemonByIdForPack(packId, req.TargetSpeciesId);
            var newName = target?.Names.GetValueOrDefault("en") ?? req.TargetSpeciesName ?? $"#{req.TargetSpeciesId}";

            if (req.EvolveBody)
            {
                var prev = mon.FusionBodySpeciesName ?? $"#{mon.FusionBodySpeciesId}";
                mon.FusionBodySpeciesId = req.TargetSpeciesId;
                mon.FusionBodySpeciesName = newName;
                var head = lockstepData.GetPokemonByIdForPack(packId, mon.SpeciesId);
                if (head is not null && target is not null)
                    mon.Types = SoloGameplayService.ComputeFusionTypes(head, target);
                SaveDiffEngine.AppendTimeline(run, "EvolutionDetected", $"{prev} (body) evolved into {newName}!", mon);
            }
            else
            {
                var prev = mon.SpeciesName;
                mon.SpeciesId = req.TargetSpeciesId;
                mon.SpeciesName = newName;
                if (mon.FusionBodySpeciesId is int bId)
                {
                    var body = lockstepData.GetPokemonByIdForPack(packId, bId);
                    if (target is not null && body is not null)
                        mon.Types = SoloGameplayService.ComputeFusionTypes(target, body);
                }
                else if (target is not null)
                {
                    mon.Types = target.Types.Select(SoloGameplayService.CapitalizeType).ToArray();
                }

                var enc = run.Encounters.FirstOrDefault(e => e.TrackedPokemonId == mon.Id);
                if (enc is not null)
                {
                    enc.CaughtSpeciesId = mon.SpeciesId;
                    enc.CaughtSpeciesName = mon.SpeciesName;
                }
                SaveDiffEngine.AppendTimeline(run, "EvolutionDetected", $"{prev} evolved into {newName}!", mon);
            }
            return Results.Ok(SaveAndBroadcast(run));
        });

        // Infinite Fusion operations
        app.MapPost("/api/runs/{id}/pokemon/fuse", (string id, FusePokemonRequest req) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            var head = run.Pokemon.FirstOrDefault(p => p.Id == req.HeadPokemonId);
            var body = run.Pokemon.FirstOrDefault(p => p.Id == req.BodyPokemonId);
            if (head is null || body is null || head.Id == body.Id)
                return Results.BadRequest(new { error = "Select two distinct Pokémon to fuse." });

            var packId = lockstepData.ResolvePackId(run.GameVersion, run.PackId);
            var headSp = lockstepData.GetPokemonByIdForPack(packId, head.SpeciesId);
            var bodySp = lockstepData.GetPokemonByIdForPack(packId, body.SpeciesId);

            head.FusionBodySpeciesId = body.SpeciesId;
            head.FusionBodySpeciesName = bodySp?.Names.GetValueOrDefault("en") ?? body.SpeciesName;
            if (headSp is not null && bodySp is not null)
                head.Types = SoloGameplayService.ComputeFusionTypes(headSp, bodySp);
            if (req.Nickname is not null) head.Nickname = req.Nickname;

            if (req.ConsumeBody)
            {
                body.Status = "Released";
                body.DeathCause = $"Fused into {head.SpeciesName}/{head.FusionBodySpeciesName}";
            }

            var enc = run.Encounters.FirstOrDefault(e => e.TrackedPokemonId == head.Id);
            if (enc is not null) enc.FusionBodySpeciesId = head.FusionBodySpeciesId;

            SaveDiffEngine.AppendTimeline(run, "PokemonFused", $"Fused {head.SpeciesName} + {head.FusionBodySpeciesName}.", head);
            return Results.Ok(SaveAndBroadcast(run));
        });

        app.MapPost("/api/runs/{id}/pokemon/{pokemonId}/swap-fusion", (string id, string pokemonId) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            var mon = run.Pokemon.FirstOrDefault(p => p.Id == pokemonId);
            if (mon is null || mon.FusionBodySpeciesId is not int bodyId)
                return Results.BadRequest(new { error = "Pokémon is not fused." });

            var packId = lockstepData.ResolvePackId(run.GameVersion, run.PackId);
            var oldHeadId = mon.SpeciesId;
            var oldHeadName = mon.SpeciesName;
            mon.SpeciesId = bodyId;
            mon.SpeciesName = mon.FusionBodySpeciesName ?? $"#{bodyId}";
            mon.FusionBodySpeciesId = oldHeadId;
            mon.FusionBodySpeciesName = oldHeadName;

            var newHead = lockstepData.GetPokemonByIdForPack(packId, mon.SpeciesId);
            var newBody = lockstepData.GetPokemonByIdForPack(packId, oldHeadId);
            if (newHead is not null && newBody is not null)
                mon.Types = SoloGameplayService.ComputeFusionTypes(newHead, newBody);

            var enc = run.Encounters.FirstOrDefault(e => e.TrackedPokemonId == mon.Id);
            if (enc is not null)
            {
                enc.CaughtSpeciesId = mon.SpeciesId;
                enc.CaughtSpeciesName = mon.SpeciesName;
                enc.FusionBodySpeciesId = mon.FusionBodySpeciesId;
            }
            return Results.Ok(SaveAndBroadcast(run));
        });

        app.MapPost("/api/runs/{id}/pokemon/{pokemonId}/split-fusion", (string id, string pokemonId, SplitFusionRequest? req) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            var mon = run.Pokemon.FirstOrDefault(p => p.Id == pokemonId);
            if (mon is null || mon.FusionBodySpeciesId is not int bodyId)
                return Results.BadRequest(new { error = "Pokémon is not fused." });

            var packId = lockstepData.ResolvePackId(run.GameVersion, run.PackId);
            var headSp = lockstepData.GetPokemonByIdForPack(packId, mon.SpeciesId);
            var bodySp = lockstepData.GetPokemonByIdForPack(packId, bodyId);
            var bodyName = mon.FusionBodySpeciesName ?? bodySp?.Names.GetValueOrDefault("en") ?? $"#{bodyId}";

            mon.FusionBodySpeciesId = null;
            mon.FusionBodySpeciesName = null;
            if (headSp is not null)
                mon.Types = headSp.Types.Select(SoloGameplayService.CapitalizeType).ToArray();

            var enc = run.Encounters.FirstOrDefault(e => e.TrackedPokemonId == mon.Id);
            if (enc is not null) enc.FusionBodySpeciesId = null;

            if (req?.SpawnBodyToBox ?? true)
            {
                run.Pokemon.Add(new TrackedPokemon
                {
                    Fingerprint = $"split-{bodyId}-{Guid.NewGuid():N}"[..16],
                    SpeciesId = bodyId,
                    SpeciesName = bodyName,
                    Level = mon.Level,
                    CurrentHp = mon.CurrentHp,
                    MaxHp = mon.MaxHp,
                    Status = "Boxed",
                    MetLocationName = mon.MetLocationName,
                    Types = bodySp?.Types.Select(SoloGameplayService.CapitalizeType).ToArray() ?? [],
                    EvolutionLineKey = bodySp is not null ? $"line:{bodySp.FamilyId}" : $"sp:{bodyId}"
                });
            }

            SaveDiffEngine.AppendTimeline(run, "PokemonSplit", $"Unfused {mon.SpeciesName} and {bodyName}.", mon);
            return Results.Ok(SaveAndBroadcast(run));
        });

        app.MapPut("/api/runs/{id}/dead-order", (string id, DeadOrderRequest req) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            run.DeadOrder = req.DeadOrder ?? [];
            return Results.Ok(SaveAndBroadcast(run));
        });

        app.MapPut("/api/runs/{id}/badges", (string id, BadgesRequest req) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            run.BadgesCount = Math.Clamp(req.BadgesCount, 0, 16);
            return Results.Ok(SaveAndBroadcast(run));
        });

        app.MapPost("/api/runs/{id}/encounters", (string id, AddEncounterRequest req) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            if (string.IsNullOrWhiteSpace(req.LocationName))
                return Results.BadRequest(new { error = "Location name is required." });

            var minId = run.Encounters.Select(e => e.LocationId).DefaultIfEmpty(0).Min();
            var nextId = minId < 0 ? minId - 1 : -1;
            run.Encounters.Insert(0, new RouteEncounter
            {
                LocationId = nextId,
                LocationName = req.LocationName.Trim(),
                RouteType = string.IsNullOrWhiteSpace(req.RouteType) ? "route" : req.RouteType.Trim(),
                Status = string.IsNullOrWhiteSpace(req.Status) ? "Pending" : req.Status.Trim(),
                Notes = req.Notes
            });
            return Results.Ok(SaveAndBroadcast(run));
        });

        app.MapPut("/api/runs/{id}/boss-notes/{bossId}", (string id, string bossId, BossNotesRequest req) =>
        {
            var run = store.SaveBossNotes(id, bossId, req.Notes);
            if (run is null) return Results.NotFound();
            watcher.Broadcast(id, new { type = "update", run });
            return Results.Ok(run);
        });

        // Journey, Outcome, Evolution Items, Stats
        app.MapPost("/api/runs/{id}/bosses/{bossId}/toggle-defeated", (string id, string bossId) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            var existing = run.DefeatedBosses.FirstOrDefault(b => string.Equals(b.BossId, bossId, StringComparison.OrdinalIgnoreCase));
            if (existing is not null)
            {
                run.DefeatedBosses.Remove(existing);
                if (!string.IsNullOrWhiteSpace(existing.BadgeName))
                    run.BadgesCount = Math.Clamp(run.DefeatedBosses.Count(b => !string.IsNullOrWhiteSpace(b.BadgeName)), 0, 16);
                SaveDiffEngine.AppendTimeline(run, "BossUnmarked", $"Unmarked {existing.Name}.", bossId: bossId);
            }
            else
            {
                SaveDiffEngine.MarkBossDefeatedInternal(run, bossId, lockstepData);
            }
            return Results.Ok(SaveAndBroadcast(run));
        });

        app.MapPut("/api/runs/{id}/outcome", (string id, OutcomeRequest req) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            var outcome = req.Outcome is "Active" or "Won" or "Lost" ? req.Outcome : "Active";
            run.Outcome = outcome;
            if (outcome == "Won")
            {
                run.WonAt = DateTimeOffset.UtcNow;
                run.LostAt = null;
                SaveDiffEngine.AppendTimeline(run, "RunWon", $"{run.Name} marked as Won!");
            }
            else if (outcome == "Lost")
            {
                run.LostAt = DateTimeOffset.UtcNow;
                run.WonAt = null;
                foreach (var ev in run.DiffEvents.Where(e => e.EventType == "RunWipeDetected" && !e.IsResolved))
                {
                    ev.IsResolved = true;
                    ev.RequiresAction = false;
                }
                SaveDiffEngine.AppendTimeline(run, "RunLost", $"{run.Name} marked as Lost.");
            }
            else
            {
                run.WonAt = null;
                run.LostAt = null;
                SaveDiffEngine.AppendTimeline(run, "RunReopened", $"{run.Name} reopened as Active.");
            }
            return Results.Ok(SaveAndBroadcast(run));
        });

        app.MapGet("/api/runs/{id}/evolution-items", (string id) =>
            store.Get(id) is { } run ? Results.Ok(lockstepData.ComputeEvolutionItems(run)) : Results.NotFound());

        app.MapGet("/api/runs/{id}/stats", (string id) =>
            store.Get(id) is { } run ? Results.Ok(lockstepData.ComputeRunStats(run)) : Results.NotFound());

        // Emulator RAM Auto-Tracking
        app.MapGet("/api/runs/{id}/sync/status", (string id) =>
            store.Get(id) is not null ? Results.Ok(syncService.GetStatus(id)) : Results.NotFound());

        app.MapPut("/api/runs/{id}/sync/config", (string id, SyncConfigRequest req) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            var mode = req.Mode is "none" or "retroarch" or "lua" ? req.Mode : run.SyncConfig.Mode;
            var host = string.IsNullOrWhiteSpace(req.Host) ? run.SyncConfig.Host : req.Host.Trim();
            if (mode == "retroarch" && !HostAllowlist.IsHostShaped(host))
                return Results.BadRequest(new { error = "Invalid host name or IP address." });
            var port = req.Port ?? run.SyncConfig.Port;
            if (port is < 1 or > 65535)
                return Results.BadRequest(new { error = "Port must be between 1 and 65535." });

            run.SyncConfig.Enabled = req.Enabled ?? (mode != "none");
            run.SyncConfig.Mode = mode;
            run.SyncConfig.Host = host;
            run.SyncConfig.Port = port;
            if (mode == "lua" && string.IsNullOrWhiteSpace(run.SyncConfig.PairCode))
                run.SyncConfig.PairCode = SoloGameplayService.GeneratePairCode();
            if (req.Policy is not null)
                run.SyncConfig.Policy = RamSyncReconciler.CleanPolicy(req.Policy);

            return Results.Ok(SaveAndBroadcast(run));
        });

        app.MapPost("/api/runs/{id}/sync/regenerate-code", (string id) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            run.SyncConfig.PairCode = SoloGameplayService.GeneratePairCode();
            return Results.Ok(SaveAndBroadcast(run));
        });

        app.MapPost("/api/runs/{id}/sync/test", async (string id, SyncTestRequest? req, CancellationToken ct) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            var mode = req?.Mode ?? run.SyncConfig.Mode;
            var host = req?.Host ?? run.SyncConfig.Host;
            var port = req?.Port ?? run.SyncConfig.Port;
            var code = req?.PairCode ?? run.SyncConfig.PairCode;
            return Results.Ok(await syncService.TestConnectionAsync(mode, host, port, code, ct));
        });

        app.MapGet("/api/runs/{id}/sync/script/{target}", (string id, string target, string? host, int? port) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            if (string.IsNullOrWhiteSpace(run.SyncConfig.PairCode))
            {
                run.SyncConfig.PairCode = SoloGameplayService.GeneratePairCode();
                store.Save(run);
            }
            var useHost = !string.IsNullOrWhiteSpace(host) ? host.Trim() : run.SyncConfig.Host;
            var usePort = port is > 0 and <= 65535 ? port.Value : LuaBridgeServer.DefaultBridgePort;
            var content = EmulatorSyncService.GenerateScript(target, useHost, usePort, run.SyncConfig.PairCode);
            if (content is null) return Results.NotFound();

            var fileName = target.ToLowerInvariant() == "bizhawk-bat"
                ? "lockstep-bizhawk-start.bat"
                : $"lockstep-{target.ToLowerInvariant()}.lua";
            return Results.File(System.Text.Encoding.UTF8.GetBytes(content), "text/plain; charset=utf-8", fileName);
        });

        // OBS Stream Overlay
        app.MapPost("/api/runs/{id}/overlay/key", (string id) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            run.OverlayKey = SoloGameplayService.GenerateOverlayKey();
            SaveAndBroadcast(run);
            return Results.Ok(new { overlayKey = run.OverlayKey });
        });

        app.MapPut("/api/runs/{id}/overlay/settings", (string id, OverlayConfig req) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            run.Overlay = new OverlayConfig
            {
                Attempt = req.Attempt is >= 0 and <= 9999 ? req.Attempt : null,
                Best = req.Best is >= 0 and <= 9999 ? req.Best : null
            };
            return Results.Ok(SaveAndBroadcast(run));
        });

        app.MapGet("/api/overlay/{overlayKey}", (string overlayKey) =>
        {
            var run = store.GetByOverlayKey(overlayKey);
            if (run is null) return Results.NotFound();
            return Results.Ok(SoloGameplayService.BuildOverlayPayload(run, lockstepData));
        });

        app.MapGet("/api/overlay/{overlayKey}/events", async (string overlayKey, HttpContext ctx, CancellationToken ct) =>
        {
            var initialRun = store.GetByOverlayKey(overlayKey);
            if (initialRun is null)
            {
                ctx.Response.StatusCode = 404;
                return;
            }

            ctx.Response.Headers.CacheControl = "no-cache";
            ctx.Response.Headers.Connection = "keep-alive";
            ctx.Response.ContentType = "text/event-stream";

            var reader = watcher.Subscribe(initialRun.Id);
            try
            {
                var initJson = JsonSerializer.Serialize(new { type = "overlay", data = SoloGameplayService.BuildOverlayPayload(initialRun, lockstepData) }, jsonOpts);
                await ctx.Response.WriteAsync($"data: {initJson}\n\n", ct);
                await ctx.Response.Body.FlushAsync(ct);

                await foreach (var _ in reader.ReadAllAsync(ct))
                {
                    var latest = store.GetByOverlayKey(overlayKey);
                    if (latest is null) break;
                    var payloadJson = JsonSerializer.Serialize(new { type = "overlay", data = SoloGameplayService.BuildOverlayPayload(latest, lockstepData) }, jsonOpts);
                    await ctx.Response.WriteAsync($"data: {payloadJson}\n\n", ct);
                    await ctx.Response.Body.FlushAsync(ct);
                }
            }
            catch (OperationCanceledException) { }
            finally
            {
                watcher.Unsubscribe(initialRun.Id, reader);
            }
        });

        // Strategy & Guide Endpoints
        app.MapGet("/api/runs/{id}/damage-moves", (string id, string pokemonId, string? bossId, int? bossMonIndex) =>
        {
            var run = store.Get(id);
            var mon = run?.Pokemon.FirstOrDefault(p => p.Id == pokemonId);
            if (run is null || mon is null) return Results.NotFound();
            if (bossId is not null)
            {
                var boss = ResolveRunPack(run)?.Bosses.FirstOrDefault(b => b.Id == bossId);
                var index = bossMonIndex ?? 0;
                if (boss is null || index < 0 || index >= boss.Team.Count) return Results.NotFound();
                mon = new TrackedPokemon { Moves = boss.Team[index].Moves };
            }
            var packId = lockstepData.ResolvePackId(run.GameVersion, run.PackId);
            return Results.Ok(lockstepData.GetDamageMoves(packId, run.GameVersion, mon));
        });

        app.MapPost("/api/runs/{id}/damage-calc", (string id, DamageCalcRequest req) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            var pack = ResolveRunPack(run);
            var boss = pack?.Bosses.FirstOrDefault(b => b.Id == req.BossId);
            if (boss is null) return Results.NotFound();
            return Results.Ok(DamageCalculator.Calculate(run, boss, req));
        });

        app.MapGet("/api/runs/{id}/guides", (string id) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            var pack = ResolveRunPack(run);
            return Results.Ok(new { hasPack = pack is not null, gameTitle = run.GameTitle, guides = pack?.Guides ?? [] });
        });

        app.MapPost("/api/runs/{id}/boss-matchup", (string id, BossMatchupRequest req) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            var pack = ResolveRunPack(run);
            var boss = pack?.Bosses.FirstOrDefault(b => b.Id == req.BossId);
            if (boss is null) return Results.NotFound();
            var team = req.PokemonIds is { } ids
                ? run.Pokemon.Where(p => ids.Contains(p.Id))
                : run.Pokemon.Where(p => p.Status == "Party");
            return Results.Ok(BossMatchupAnalyzer.Analyze(boss, team, run.GameVersion, run.Generation));
        });

        app.MapGet("/api/runs/{id}/bosses", (string id) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            var pack = ResolveRunPack(run);
            var nextCap = pack is not null
                ? SaveDiffEngine.GetEffectiveNextLevelCap(run, pack)
                : gameData.GetNextLevelCap(!string.IsNullOrWhiteSpace(run.PackId) ? run.PackId : run.GameVersion, run.BadgesCount);
            return Results.Ok(new
            {
                hasPack = pack is not null,
                badgesCount = run.BadgesCount,
                nextLevelCap = nextCap,
                bosses = pack?.Bosses ?? [],
                defeatedBosses = run.DefeatedBosses
            });
        });

        app.MapPost("/api/runs/{id}/type-coverage", (string id, TypeCoverageRequest? req) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();
            var team = req?.PokemonIds is { } ids
                ? run.Pokemon.Where(p => ids.Contains(p.Id))
                : run.Pokemon.Where(p => p.Status == "Party");
            var game = lockstepData.GetGameInfo(lockstepData.ResolvePackId(run.GameVersion, run.PackId));
            return Results.Ok(TypeChart.Analyze(team, game?.DataGeneration ?? run.Generation));
        });

        app.MapGet("/api/runs/{id}/export/showdown", (string id, string? scope, string? pokemonId) =>
        {
            var run = store.Get(id);
            if (run is null) return Results.NotFound();

            IEnumerable<TrackedPokemon> selected = scope switch
            {
                "one" when pokemonId is not null => run.Pokemon.Where(p => p.Id == pokemonId),
                "box" => run.Pokemon.Where(p => p.Status == "Boxed"),
                "all" => run.Pokemon.Where(p => p.Status is "Party" or "Boxed"),
                _ => run.Pokemon.Where(p => p.Status == "Party")
            };
            return Results.Ok(new { text = ShowdownExporter.Export(selected) });
        });

        return app;
    }

    public sealed record CreateRunRequest(
        string Name,
        string GameVersion,
        int Generation = 3,
        Ruleset? Ruleset = null,
        string? PackId = null,
        bool IsRandomized = false,
        bool FreeTeamMode = false,
        string? HouseRulesMarkdown = null,
        OverlayConfig? Overlay = null
    );

    public sealed record UpdateRunRequest(
        string? Name,
        Ruleset? Ruleset,
        string? PackId = null,
        bool? IsRandomized = null,
        bool? FreeTeamMode = null,
        string? HouseRulesMarkdown = null,
        List<int>? HiddenRouteIds = null,
        List<int>? EncounterOrder = null,
        OverlayConfig? Overlay = null
    );

    public sealed record WatchRequest(string? Path);
    public sealed record ResolveEventRequest(string Action, string? DeathCause = null, string? DeathLocation = null, int? RouteId = null, string? BossId = null);
    public sealed record UpdateEncounterRequest(string? Status, string? Notes);
    public sealed record UpdatePokemonRequest(
        string? Status,
        string? DeathCause,
        string? DeathLocation,
        string? Nickname = null,
        int? Level = null,
        int? CurrentHp = null,
        int? MaxHp = null,
        string? HeldItem = null,
        string[]? Moves = null,
        string? Ability = null,
        string? Nature = null
    );
    public sealed record ManualCatchRequest(
        int? SpeciesId,
        string? SpeciesName = null,
        int? FusionBodySpeciesId = null,
        string? FusionBodySpeciesName = null,
        string? Nickname = null,
        int? Level = null,
        string? Status = null,
        bool IsShiny = false,
        string? Ball = null,
        string? Notes = null,
        bool? AddToParty = null,
        DateTimeOffset? CaughtAt = null
    );
    public sealed record ManualPokemonRequest(
        int SpeciesId,
        string? SpeciesName = null,
        int? FusionBodySpeciesId = null,
        string? FusionBodySpeciesName = null,
        string? Nickname = null,
        int? Level = null,
        string? Status = null,
        bool IsShiny = false,
        string? Ball = null,
        string? MetLocationName = null
    );
    public sealed record EvolvePokemonRequest(int TargetSpeciesId, string? TargetSpeciesName = null, bool EvolveBody = false);
    public sealed record FusePokemonRequest(string HeadPokemonId, string BodyPokemonId, bool ConsumeBody = true, string? Nickname = null);
    public sealed record SplitFusionRequest(bool SpawnBodyToBox = true);
    public sealed record OutcomeRequest(string Outcome);
    public sealed record RulePresetRequest(string? Id, string Name, Ruleset? Ruleset, string? HouseRulesMarkdown);
    public sealed record BackupImportRequest(List<Run>? Runs, List<RulePreset>? Presets);
    public sealed record SyncConfigRequest(bool? Enabled, string? Mode, string? Host, int? Port, SyncPolicy? Policy);
    public sealed record SyncTestRequest(string? Mode, string? Host, int? Port, string? PairCode);
    public sealed record TypeCoverageRequest(List<string>? PokemonIds);
    public sealed record BossMatchupRequest(string BossId, List<string>? PokemonIds = null);
    public sealed record DeadOrderRequest(List<string>? DeadOrder);
    public sealed record BadgesRequest(int BadgesCount);
    public sealed record AddEncounterRequest(string LocationName, string? Status = null, string? Notes = null, string? RouteType = null);
    public sealed record BossNotesRequest(string? Notes);
}
