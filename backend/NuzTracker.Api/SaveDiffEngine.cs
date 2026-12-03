namespace NuzTracker.Api;

public static class SaveDiffEngine
{
    public static List<DiffEvent> ApplySnapshot(Run run, ParsedSave save, GamePack? pack, LockstepDataService? lockstepData = null)
    {
        var emitted = new List<DiffEvent>();

        run.GameVersion = save.GameVersion;
        if (string.IsNullOrWhiteSpace(run.PackId) && lockstepData is not null)
            run.PackId = lockstepData.ResolvePackId(save.GameVersion);
        run.GameTitle = string.IsNullOrWhiteSpace(pack?.Title) ? save.GameTitle : pack.Title;
        run.Generation = save.Generation;
        run.TrainerName = save.TrainerName;
        run.PlayTime = save.PlayTime;
        run.LastSaveHash = save.FileHash;
        run.LastSyncedAt = DateTimeOffset.UtcNow;

        // Seed encounter table on first sync if empty
        if (run.Encounters.Count == 0)
        {
            var lsRoutes = !string.IsNullOrWhiteSpace(run.PackId) && lockstepData is not null
                ? lockstepData.GetRoutes(run.PackId)
                : [];
            if (lsRoutes.Count > 0)
            {
                run.Encounters = lsRoutes.Select(r => new RouteEncounter
                {
                    LocationId = r.Id,
                    LocationName = r.Names.GetValueOrDefault("en") ?? r.Names.Values.FirstOrDefault() ?? $"Route {r.Id}",
                    RouteType = r.Type,
                    IsPostgame = r.Postgame,
                    Region = r.Region
                }).ToList();
            }
            else if (save.Locations.Count > 0)
            {
                run.Encounters = save.Locations
                    .Select(l => new RouteEncounter { LocationId = l.LocationId, LocationName = l.LocationName })
                    .ToList();
            }
        }

        if (save.BadgesCount > run.BadgesCount)
        {
            var badgeEv = new DiffEvent
            {
                EventType = "BadgesUpdated",
                Message = $"Badges updated: {run.BadgesCount} → {save.BadgesCount}",
                RequiresAction = false,
                IsResolved = true
            };
            emitted.Add(badgeEv);
            AppendTimeline(run, badgeEv.EventType, badgeEv.Message);
            run.BadgesCount = save.BadgesCount;
        }

        var isInitialImport = run.Pokemon.Count == 0;

        // Safe deduplicated lookup maps (prevents crash on colliding fingerprints/ECs)
        var existingByFp = new Dictionary<string, TrackedPokemon>(StringComparer.Ordinal);
        var existingByGameKey = new Dictionary<string, TrackedPokemon>(StringComparer.OrdinalIgnoreCase);
        foreach (var existing in run.Pokemon)
        {
            if (!string.IsNullOrEmpty(existing.Fingerprint))
                existingByFp.TryAdd(existing.Fingerprint, existing);
            if (!string.IsNullOrEmpty(existing.GameKey))
                existingByGameKey.TryAdd(existing.GameKey, existing);
        }

        var seenIds = new HashSet<string>();
        var packLocations = !string.IsNullOrWhiteSpace(run.PackId) && lockstepData is not null
            ? lockstepData.GetLocationsMap(run.PackId)
            : null;

        foreach (var incoming in save.Pokemon)
        {
            TrackedPokemon? tracked = null;
            if (!string.IsNullOrEmpty(incoming.Fingerprint))
                existingByFp.TryGetValue(incoming.Fingerprint, out tracked);
            if (tracked is null && !string.IsNullOrEmpty(incoming.GameKey))
                existingByGameKey.TryGetValue(incoming.GameKey, out tracked);

            if (tracked is not null)
            {
                seenIds.Add(tracked.Id);

                // Detect faint in party
                if (incoming.IsParty && incoming.CurrentHp == 0 && tracked.Status != "Dead" && tracked.CurrentHp > 0)
                {
                    var ev = new DiffEvent
                    {
                        EventType = "FaintDetected",
                        Message = $"{DisplayName(incoming)} dropped to 0 HP in party.",
                        PokemonId = tracked.Id,
                        SpeciesName = incoming.SpeciesName,
                        Nickname = incoming.Nickname,
                        RequiresAction = true
                    };
                    emitted.Add(ev);
                    AppendTimeline(run, ev.EventType, ev.Message, tracked);
                }

                // Detect move to designated Graveyard PC box
                if (!incoming.IsParty &&
                    run.Ruleset.GraveyardBoxIndex is int graveBox &&
                    incoming.BoxIndex == graveBox &&
                    tracked.BoxIndex != graveBox &&
                    tracked.Status != "Dead")
                {
                    var ev = new DiffEvent
                    {
                        EventType = "MovedToGraveBox",
                        Message = $"{DisplayName(incoming)} was moved to Graveyard Box {graveBox + 1}.",
                        PokemonId = tracked.Id,
                        SpeciesName = incoming.SpeciesName,
                        Nickname = incoming.Nickname,
                        RequiresAction = true
                    };
                    emitted.Add(ev);
                    AppendTimeline(run, ev.EventType, ev.Message, tracked);
                }

                // Detect evolution
                if (tracked.SpeciesId != incoming.SpeciesId)
                {
                    var ev = new DiffEvent
                    {
                        EventType = "EvolutionDetected",
                        Message = $"{tracked.SpeciesName} evolved into {incoming.SpeciesName}!",
                        PokemonId = tracked.Id,
                        SpeciesName = incoming.SpeciesName,
                        Nickname = incoming.Nickname,
                        RequiresAction = false,
                        IsResolved = true
                    };
                    emitted.Add(ev);
                    AppendTimeline(run, ev.EventType, ev.Message, tracked);
                }

                UpdateFromParsed(tracked, incoming);
            }
            else
            {
                var shinyExempt = run.Ruleset.ShinyClause && incoming.IsShiny;
                var isDupe = !shinyExempt &&
                             run.Ruleset.DupesClause &&
                             run.Pokemon.Any(p =>
                                 p.EvolutionLineKey == incoming.EvolutionLineKey &&
                                 p.Status != "Released" &&
                                 !(run.Ruleset.StaticClauseExempt && p.IsStatic));

                var added = new TrackedPokemon
                {
                    Fingerprint = incoming.Fingerprint,
                    GameKey = incoming.GameKey,
                    Status = incoming.IsParty ? "Party" : "Boxed"
                };
                UpdateFromParsed(added, incoming);
                run.Pokemon.Add(added);
                seenIds.Add(added.Id);

                if (!string.IsNullOrEmpty(added.Fingerprint))
                    existingByFp.TryAdd(added.Fingerprint, added);
                if (!string.IsNullOrEmpty(added.GameKey))
                    existingByGameKey.TryAdd(added.GameKey, added);

                // Resolve encounter route: check Lockstep locations.json map first, else direct PKHeX locationId
                RouteEncounter? encounter = null;
                if (packLocations is not null && packLocations.TryGetValue(incoming.MetLocationId.ToString(), out var mappedRoutes))
                    encounter = run.Encounters.FirstOrDefault(e => mappedRoutes.Contains(e.LocationId) && e.Status == "Pending");
                encounter ??= run.Encounters.FirstOrDefault(e => e.LocationId == incoming.MetLocationId);

                if (encounter is null && incoming.MetLocationId > 0)
                {
                    encounter = new RouteEncounter
                    {
                        LocationId = incoming.MetLocationId,
                        LocationName = incoming.MetLocationName
                    };
                    run.Encounters.Add(encounter);
                }

                if (encounter is not null && encounter.Status == "Pending")
                {
                    encounter.Status = incoming.IsShiny ? "Shiny" : encounter.RouteType == "static" ? "Static" : "Caught";
                    encounter.TrackedPokemonId = added.Id;
                    encounter.CaughtSpeciesId = incoming.SpeciesId;
                    encounter.CaughtSpeciesName = incoming.SpeciesName;
                    encounter.IsShiny = incoming.IsShiny;
                    encounter.CaughtAt ??= DateTimeOffset.UtcNow;
                    added.RouteId = encounter.LocationId;
                    added.IsStatic = encounter.RouteType == "static";
                    if (!run.EncounterOrder.Contains(encounter.LocationId))
                        run.EncounterOrder.Add(encounter.LocationId);
                }

                if (!isInitialImport)
                {
                    var ev = new DiffEvent
                    {
                        EventType = "NewCatchDetected",
                        Message = isDupe
                            ? $"New catch: {DisplayName(incoming)} at {incoming.MetLocationName} (Dupes Clause triggered!)"
                            : $"New catch: {DisplayName(incoming)} at {incoming.MetLocationName}",
                        PokemonId = added.Id,
                        SpeciesName = incoming.SpeciesName,
                        Nickname = incoming.Nickname,
                        LocationId = incoming.MetLocationId,
                        LocationName = incoming.MetLocationName,
                        IsDupe = isDupe,
                        RequiresAction = false,
                        IsResolved = true
                    };
                    emitted.Add(ev);
                    AppendTimeline(run, ev.EventType, ev.Message, added, encounter?.LocationName ?? incoming.MetLocationName);
                }
            }
        }

        // Detect missing Pokémon (released or moved out of save)
        if (!isInitialImport)
        {
            foreach (var existing in run.Pokemon)
            {
                if ((existing.Status is "Party" or "Boxed") && !seenIds.Contains(existing.Id))
                {
                    var ev = new DiffEvent
                    {
                        EventType = "PokemonMissing",
                        Message = $"{DisplayName(existing)} is no longer in Party or PC Boxes.",
                        PokemonId = existing.Id,
                        SpeciesName = existing.SpeciesName,
                        Nickname = existing.Nickname,
                        RequiresAction = true
                    };
                    emitted.Add(ev);
                    AppendTimeline(run, ev.EventType, ev.Message, existing);
                }
            }
        }

        // Level cap check on active party
        if (run.Ruleset.LevelCaps && pack is not null)
        {
            var nextCap = GetEffectiveNextLevelCap(run, pack);
            if (nextCap is int cap)
            {
                foreach (var partyMon in run.Pokemon.Where(p => p.Status == "Party" && p.Level > cap))
                {
                    emitted.Add(new DiffEvent
                    {
                        EventType = "LevelCapWarning",
                        Message = $"{DisplayName(partyMon)} (Lv.{partyMon.Level}) exceeds next boss level cap (Lv.{cap}).",
                        PokemonId = partyMon.Id,
                        SpeciesName = partyMon.SpeciesName,
                        Nickname = partyMon.Nickname,
                        RequiresAction = false,
                        IsResolved = true
                    });
                }
            }
        }

        // Wipe detection
        if (!isInitialImport && run.Outcome == "Active")
        {
            var livingCount = run.Pokemon.Count(p => p.Status is "Party" or "Boxed");
            var deadCount = run.Pokemon.Count(p => p.Status == "Dead");
            var outOfLives = run.Ruleset.MaxLives is int maxLives && deadCount >= maxLives;
            var hasOpenWipe = run.DiffEvents.Any(e => e.EventType == "RunWipeDetected" && !e.IsResolved);
            if ((livingCount == 0 || outOfLives) && !hasOpenWipe)
            {
                var msg = outOfLives
                    ? $"All {run.Ruleset.MaxLives} lives exhausted — mark run as Lost?"
                    : "No living Pokémon remain in Party or PC Boxes — mark run as Lost?";
                var wipeEv = new DiffEvent
                {
                    EventType = "RunWipeDetected",
                    Message = msg,
                    RequiresAction = true
                };
                emitted.Add(wipeEv);
                AppendTimeline(run, wipeEv.EventType, msg);
            }
        }

        run.DiffEvents.AddRange(emitted);
        if (run.DiffEvents.Count > 100)
            run.DiffEvents = run.DiffEvents.TakeLast(100).ToList();

        return emitted;
    }

    public static int? GetEffectiveNextLevelCap(Run run, GamePack pack)
    {
        var defeatedIds = run.DefeatedBosses.Select(b => b.BossId).ToHashSet(StringComparer.OrdinalIgnoreCase);
        var candidates = pack.Bosses.Where(b => b.LevelCap > 0 && !defeatedIds.Contains(b.Id) && b.BadgeIndex > run.BadgesCount);
        if (run.Ruleset.LevelCapsGymsAndLeagueOnly)
            candidates = candidates.Where(b => b.Category is "Gym" or "Elite Four" or "Champion");
        return candidates.FirstOrDefault()?.LevelCap;
    }

    public static bool ResolveEvent(
        Run run,
        string eventId,
        string action,
        string? deathCause,
        string? deathLocation,
        int? routeId = null,
        string? bossId = null,
        LockstepDataService? lockstepData = null)
    {
        var ev = run.DiffEvents.FirstOrDefault(e => e.Id == eventId);
        if (ev is null) return false;

        if (action == "mark_run_lost")
        {
            run.Outcome = "Lost";
            run.LostAt = DateTimeOffset.UtcNow;
            AppendTimeline(run, "RunLost", "Run marked as Lost.");
        }
        else if (action == "dismiss_sync")
        {
            if (!string.IsNullOrWhiteSpace(ev.SyncKey) && !run.SyncConfig.DismissedSyncKeys.Contains(ev.SyncKey))
                run.SyncConfig.DismissedSyncKeys.Add(ev.SyncKey);
        }
        else if (action == "confirm_catch" && routeId is int targetRouteId)
        {
            var enc = run.Encounters.FirstOrDefault(e => e.LocationId == targetRouteId);
            if (enc is not null)
            {
                var mon = ev.PokemonId is not null ? run.Pokemon.FirstOrDefault(p => p.Id == ev.PokemonId) : null;
                if (mon is null && ev.SpeciesId is int sid)
                {
                    var pkName = lockstepData?.GetPokemonByIdForPack(lockstepData.ResolvePackId(run.GameVersion, run.PackId), sid)?.Names.GetValueOrDefault("en")
                        ?? ev.SpeciesName
                        ?? $"#{sid}";
                    mon = new TrackedPokemon
                    {
                        Fingerprint = ev.SyncKey ?? $"ram-{sid}-{Guid.NewGuid():N}",
                        GameKey = ev.SyncKey,
                        SpeciesId = sid,
                        SpeciesName = pkName,
                        Nickname = ev.Nickname ?? "",
                        IsShiny = ev.IsShiny,
                        Status = "Boxed",
                        RouteId = targetRouteId,
                        MetLocationId = targetRouteId,
                        MetLocationName = enc.LocationName,
                        IsStatic = enc.RouteType == "static"
                    };
                    run.Pokemon.Add(mon);
                    AppendTimeline(run, "PokemonCaught", $"Caught {DisplayName(mon)} at {enc.LocationName}.", mon, enc.LocationName);
                }
                if (mon is not null)
                {
                    enc.Status = mon.IsShiny ? "Shiny" : enc.RouteType == "static" ? "Static" : "Caught";
                    enc.TrackedPokemonId = mon.Id;
                    enc.CaughtSpeciesId = mon.SpeciesId;
                    enc.CaughtSpeciesName = mon.SpeciesName;
                    enc.IsShiny = mon.IsShiny;
                    enc.CaughtAt ??= DateTimeOffset.UtcNow;
                    mon.RouteId = enc.LocationId;
                    mon.IsStatic = enc.RouteType == "static";
                    if (!run.EncounterOrder.Contains(enc.LocationId))
                        run.EncounterOrder.Add(enc.LocationId);
                }
            }
        }
        else if (action == "confirm_badge")
        {
            var effectiveBossId = !string.IsNullOrWhiteSpace(bossId) ? bossId : ev.BossId;
            if (!string.IsNullOrWhiteSpace(effectiveBossId))
                MarkBossDefeatedInternal(run, effectiveBossId, lockstepData);
        }
        else if (ev.PokemonId is not null)
        {
            var mon = run.Pokemon.FirstOrDefault(p => p.Id == ev.PokemonId);
            if (mon is not null)
            {
                switch (action)
                {
                    case "mark_dead":
                        MarkPokemonDead(run, mon, deathCause, deathLocation, lockstepData);
                        break;
                    case "mark_boxed":
                        mon.Status = "Boxed";
                        run.DeadOrder.Remove(mon.Id);
                        break;
                    case "mark_released":
                        mon.Status = "Released";
                        break;
                }
            }
        }

        ev.IsResolved = true;
        ev.RequiresAction = false;
        return true;
    }

    public static void MarkPokemonDead(Run run, TrackedPokemon mon, string? deathCause, string? deathLocation, LockstepDataService? lockstepData = null)
    {
        mon.Status = "Dead";
        mon.DeathCause = string.IsNullOrWhiteSpace(deathCause) ? "Fainted in battle" : deathCause.Trim();
        mon.DeathLocation = string.IsNullOrWhiteSpace(deathLocation) ? mon.MetLocationName : deathLocation.Trim();
        mon.DiedAt ??= DateTimeOffset.UtcNow;
        if (!run.DeadOrder.Contains(mon.Id)) run.DeadOrder.Add(mon.Id);

        // Stamp next open boss fight for death-point tracking
        var packId = lockstepData?.ResolvePackId(run.GameVersion, run.PackId) ?? run.PackId;
        if (lockstepData is not null && !string.IsNullOrWhiteSpace(packId))
        {
            var caps = lockstepData.GetLevelCaps(packId);
            if (!run.Ruleset.IncludeKanto)
                caps = caps.Where(c => !string.Equals(c.Region, "kanto", StringComparison.OrdinalIgnoreCase)).ToList();
            var defeatedIds = run.DefeatedBosses.Where(d => d.LevelCapId.HasValue).Select(d => d.LevelCapId!.Value).ToHashSet();
            var nextCap = caps.FirstOrDefault(c => !defeatedIds.Contains(c.Id));
            if (nextCap is not null)
            {
                mon.DeathNextBossCapId = nextCap.Id;
                mon.DeathNextBossName = nextCap.Names.GetValueOrDefault("en");
            }
        }

        AppendTimeline(run, "PokemonDied", $"{DisplayName(mon)} died ({mon.DeathCause}).", mon);
    }

    public static void MarkBossDefeatedInternal(Run run, string bossId, LockstepDataService? lockstepData)
    {
        if (run.DefeatedBosses.Any(b => b.BossId == bossId)) return;
        int? capId = null;
        if (bossId.StartsWith("ls-", StringComparison.OrdinalIgnoreCase) && int.TryParse(bossId[3..], out var parsedCapId))
            capId = parsedCapId;

        var packId = lockstepData?.ResolvePackId(run.GameVersion, run.PackId) ?? run.PackId;
        var cap = capId.HasValue && lockstepData is not null
            ? lockstepData.GetLevelCaps(packId).FirstOrDefault(c => c.Id == capId.Value)
            : null;

        var teamSnapshot = run.Pokemon
            .Where(p => p.Status == "Party")
            .Select(p => new TeamSnapshotEntry
            {
                SpeciesId = p.SpeciesId,
                SpeciesName = p.SpeciesName,
                Nickname = p.Nickname,
                Level = p.Level,
                IsShiny = p.IsShiny,
                FusionBodySpeciesId = p.FusionBodySpeciesId,
                FusionBodySpeciesName = p.FusionBodySpeciesName
            })
            .ToList();

        var rec = new DefeatedBossRecord
        {
            BossId = bossId,
            LevelCapId = capId,
            Name = cap?.Names.GetValueOrDefault("en") ?? bossId,
            LevelCap = cap?.MaxLevel,
            BadgeName = cap?.Badge?.GetValueOrDefault("en"),
            DefeatedAt = DateTimeOffset.UtcNow,
            TeamSnapshot = teamSnapshot
        };
        run.DefeatedBosses.Add(rec);
        if (rec.BadgeName is not null)
        {
            var earnedBadges = run.DefeatedBosses.Count(d => !string.IsNullOrWhiteSpace(d.BadgeName));
            if (earnedBadges > run.BadgesCount)
                run.BadgesCount = Math.Clamp(earnedBadges, 0, 16);
        }
        AppendTimeline(run, "BossDefeated", $"Defeated {rec.Name}{(rec.LevelCap is int lc ? $" (Cap Lv.{lc})" : "")}!", bossId: bossId);
    }

    public static void AppendTimeline(Run run, string eventType, string message, TrackedPokemon? mon = null, string? locationName = null, string? bossId = null)
    {
        run.Timeline.Add(new RunTimelineEvent
        {
            EventType = eventType,
            Message = message,
            PokemonId = mon?.Id,
            SpeciesId = mon?.SpeciesId,
            SpeciesName = mon?.SpeciesName,
            Nickname = mon?.Nickname,
            LocationName = locationName ?? mon?.MetLocationName,
            BossId = bossId,
            CreatedAt = DateTimeOffset.UtcNow
        });
    }

    private static void UpdateFromParsed(TrackedPokemon target, ParsedPokemon src)
    {
        target.SpeciesId = src.SpeciesId;
        target.SpeciesName = src.SpeciesName;
        target.Nickname = src.Nickname;
        target.Form = src.Form;
        target.Level = src.Level;
        target.CurrentHp = src.CurrentHp;
        target.MaxHp = src.MaxHp;
        if (!string.IsNullOrEmpty(src.GameKey))
            target.GameKey = src.GameKey;
        if (target.Status is not ("Dead" or "Released"))
            target.Status = src.IsParty ? "Party" : "Boxed";
        target.BoxIndex = src.BoxIndex;
        target.SlotIndex = src.SlotIndex;
        target.MetLocationId = src.MetLocationId;
        target.MetLocationName = src.MetLocationName;
        target.Nature = src.Nature;
        target.Ability = src.Ability;
        target.HeldItem = src.HeldItem;
        target.Moves = src.Moves;
        target.Ivs = src.Ivs;
        target.Evs = src.Evs;
        target.Types = src.Types;
        target.IsShiny = src.IsShiny;
        target.Gender = src.Gender;
        target.Ball = src.Ball;
        target.EvolutionLineKey = src.EvolutionLineKey;
    }

    private static string DisplayName(ParsedPokemon p) =>
        string.IsNullOrWhiteSpace(p.Nickname) || string.Equals(p.Nickname, p.SpeciesName, StringComparison.OrdinalIgnoreCase)
            ? p.SpeciesName
            : $"{p.Nickname} ({p.SpeciesName})";

    private static string DisplayName(TrackedPokemon p) =>
        string.IsNullOrWhiteSpace(p.Nickname) || string.Equals(p.Nickname, p.SpeciesName, StringComparison.OrdinalIgnoreCase)
            ? p.SpeciesName
            : $"{p.Nickname} ({p.SpeciesName})";
}
