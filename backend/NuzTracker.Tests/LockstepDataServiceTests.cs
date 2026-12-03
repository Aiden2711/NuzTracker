using System.Text.Json;
using NuzTracker.Api;

namespace NuzTracker.Tests;

public sealed class LockstepDataServiceTests : IDisposable
{
    private readonly string _tempCustomDir = Path.Combine(Path.GetTempPath(), $"nuztracker-custom-{Guid.NewGuid():N}");
    private readonly LockstepDataService _data;

    public LockstepDataServiceTests()
    {
        _data = new LockstepDataService(customGamesDir: _tempCustomDir);
    }

    public void Dispose()
    {
        if (Directory.Exists(_tempCustomDir))
            Directory.Delete(_tempCustomDir, recursive: true);
    }

    [Fact]
    public void BuiltInPacks_LoadsAll49Packs()
    {
        Assert.True(_data.IsAvailable);
        var packs = _data.ListPacks();
        Assert.True(packs.Count >= 49, $"Expected at least 49 packs, found {packs.Count}");
        Assert.Contains(packs, p => p.Id == "emerald");
        Assert.Contains(packs, p => p.Id == "platinum");
        Assert.Contains(packs, p => p.Id == "radical-red");
        Assert.Contains(packs, p => p.Id == "infinite-fusion-classic");
        Assert.Contains(packs, p => p.Id == "scarlet-violet");
    }

    [Theory]
    [InlineData("R", 3)]
    [InlineData("D", 4)]
    [InlineData("B", 5)]
    [InlineData("SL", 9)]
    [InlineData("radical-red", 3)]
    public void SynthesizeNuzTrackerPack_ReturnsRoutesAndBosses(string versionOrPack, int expectedGen)
    {
        var gameData = new GameData(lockstep: _data);
        var pack = gameData.GetPack(versionOrPack);
        Assert.NotNull(pack);
        Assert.Equal(expectedGen, pack!.Generation);
        Assert.NotEmpty(pack.Bosses);
    }

    [Fact]
    public void ValidateAndSaveCustomPack_EnforcesPrefixAndPersistsAtomically()
    {
        using var invalidDoc = JsonDocument.Parse("""
        {
          "format": "lockstep-game-pack",
          "version": 1,
          "game": {
            "id": "my-hack",
            "generation": 3,
            "dexLimit": 386,
            "spriteSet": "emerald",
            "versionGroup": "emerald",
            "names": { "en": "My Hack" }
          },
          "routes": [
            { "id": 1, "names": { "en": "Route 1" }, "type": "route" }
          ],
          "levelcaps": []
        }
        """);

        var (invalidIssues, savedNull) = _data.ValidateAndSaveCustomPack(invalidDoc.RootElement);
        Assert.Null(savedNull);
        Assert.Contains(invalidIssues, i => i.Level == "error" && i.Message.Contains("custom-"));

        using var validDoc = JsonDocument.Parse("""
        {
          "format": "lockstep-game-pack",
          "version": 1,
          "game": {
            "id": "custom-test-hack",
            "generation": 3,
            "dexLimit": 386,
            "spriteSet": "emerald",
            "versionGroup": "emerald",
            "names": { "en": "Test Custom Hack" }
          },
          "routes": [
            { "id": 1, "names": { "en": "Starter Town" }, "type": "static" },
            { "id": 2, "names": { "en": "Route 101" }, "type": "route" }
          ],
          "levelcaps": [
            { "id": 1, "names": { "en": "Roxanne" }, "location": { "en": "Rustboro" }, "badge": { "en": "Stone Badge" }, "max_level": 15, "kind": "gym" }
          ]
        }
        """);

        var (validIssues, savedId) = _data.ValidateAndSaveCustomPack(validDoc.RootElement);
        Assert.DoesNotContain(validIssues, i => i.Level == "error");
        Assert.Equal("custom-test-hack", savedId);

        var packs = _data.ListPacks();
        Assert.Contains(packs, p => p.Id == "custom-test-hack" && p.IsCustom);

        var readBack = _data.ReadCustomPackBundle("custom-test-hack");
        Assert.NotNull(readBack);

        Assert.True(_data.DeleteCustomPack("custom-test-hack"));
        Assert.DoesNotContain(_data.ListPacks(), p => p.Id == "custom-test-hack");
    }

    [Fact]
    public void StrategyReference_UsesIndependentSourcesAndGameLearnsets()
    {
        var catalog = _data.GetTmCatalog("emerald", "platinum");
        Assert.Equal("hm", catalog["surf"].Machine?.Kind);
        Assert.Null(catalog["surf"].Tutor);
        Assert.Equal("hm", catalog["dive"].Machine?.Kind);
        Assert.Contains(7, catalog["dive"].Tutor!);
        Assert.Contains(25, catalog["thunder-punch"].Tutor!);

        var moves = _data.GetDamageMoves("emerald", "E", new TrackedPokemon
        {
            SpeciesId = 25,
            Moves = ["Thunderbolt"]
        });
        Assert.Contains(moves, move => move.Name == "Thunder Shock" && move.Power == 40);
        Assert.Contains(moves, move => move.Name == "Thunderbolt" && move.Power == 95);
        Assert.Contains(moves, move => move.Name == "Double Team");
        Assert.DoesNotContain(moves, move => move.Name == "Electro Ball");
    }

    [Fact]
    public void QueryTmLearners_MatchesBaseAndFusionBodySpecies()
    {
        var pool = new List<TrackedPokemon>
        {
            new() { Id = "p1", SpeciesId = 25, SpeciesName = "Pikachu", Status = "Party", Level = 18 },
            new() { Id = "p2", SpeciesId = 1, SpeciesName = "Bulbasaur", FusionBodySpeciesId = 25, FusionBodySpeciesName = "Pikachu", Status = "Boxed", Level = 15 },
            new() { Id = "p3", SpeciesId = 129, SpeciesName = "Magikarp", Status = "Boxed", Level = 5 },
            new() { Id = "p4", SpeciesId = 25, SpeciesName = "Pikachu", Status = "Dead", Level = 20 }
        };

        var results = _data.QueryTmLearners("firered", "thunderbolt", pool);
        Assert.Contains(results, r => r.PokemonId == "p1" && r.Methods.Contains("tm"));
        Assert.Contains(results, r => r.PokemonId == "p2" && r.FusionBodySpeciesId == 25);
        Assert.DoesNotContain(results, r => r.PokemonId == "p3");
        Assert.DoesNotContain(results, r => r.PokemonId == "p4");
    }

    [Fact]
    public void ComputeEvolutionItems_FindsBranchingAndBodyItemEvolutions()
    {
        var run = new Run
        {
            PackId = "firered",
            GameVersion = "FR",
            Generation = 3,
            Pokemon =
            [
                new TrackedPokemon { Id = "e1", SpeciesId = 133, SpeciesName = "Eevee", Status = "Party", Level = 20 },
                new TrackedPokemon { Id = "f1", SpeciesId = 1, SpeciesName = "Bulbasaur", FusionBodySpeciesId = 25, Status = "Boxed", Level = 18 },
                new TrackedPokemon { Id = "d1", SpeciesId = 25, SpeciesName = "Pikachu", Status = "Dead", Level = 18 }
            ]
        };

        var items = _data.ComputeEvolutionItems(run);
        Assert.Contains(items, i => i.PokemonId == "e1" && i.Alternative && i.ItemSlug == "thunder-stone");
        Assert.Contains(items, i => i.PokemonId == "f1" && i.IsFusionBody && i.ItemSlug == "thunder-stone");
        Assert.DoesNotContain(items, i => i.PokemonId == "d1");
    }

    [Fact]
    public void ComputeRunStats_AggregatesSegmentsDeathsAndHallOfFame()
    {
        var caps = _data.GetLevelCaps("emerald");
        var firstCap = caps[0];
        var t0 = DateTimeOffset.UtcNow.AddHours(-3);
        var run = new Run
        {
            PackId = "emerald",
            GameVersion = "E",
            Outcome = "Won",
            WonAt = t0.AddHours(2),
            CreatedAt = t0,
            Encounters =
            [
                new RouteEncounter { LocationId = 1, LocationName = "Route 101", Status = "Caught", CaughtAt = t0.AddMinutes(10) },
                new RouteEncounter { LocationId = 2, LocationName = "Route 102", Status = "Fled", CaughtAt = t0.AddMinutes(20) },
                new RouteEncounter { LocationId = 3, LocationName = "Route 103", Status = "Shiny", CaughtAt = t0.AddMinutes(40) }
            ],
            Pokemon =
            [
                new TrackedPokemon { Id = "m1", SpeciesId = 258, SpeciesName = "Mudkip", Status = "Dead", DiedAt = t0.AddMinutes(30), DeathNextBossCapId = firstCap.Id }
            ],
            DefeatedBosses =
            [
                new DefeatedBossRecord { BossId = $"ls-{firstCap.Id}", LevelCapId = firstCap.Id, Name = firstCap.Names["en"], LevelCap = firstCap.MaxLevel, DefeatedAt = t0.AddHours(1) }
            ]
        };
        SaveDiffEngine.AppendTimeline(run, "RunWon", "Champion!");

        var stats = _data.ComputeRunStats(run);
        Assert.Equal("Won", stats.Outcome);
        Assert.Equal(2, stats.Caught);
        Assert.Equal(1, stats.Missed);
        Assert.Equal(1, stats.Deaths);
        Assert.Equal(66.7, stats.CatchRate);
        Assert.Single(stats.HallOfFame);
        Assert.Single(stats.Timeline);
        Assert.Contains(stats.Segments, s => s.CapId == firstCap.Id && s.Caught == 2 && s.Missed == 1 && s.Deaths == 1);
    }

    [Fact]
    public void SaveDiffEngine_HandlesDuplicateFingerprintsAndRunWipeResolution()
    {
        var run = new Run
        {
            PackId = "emerald",
            GameVersion = "E",
            Generation = 3,
            Ruleset = new Ruleset { DupesClause = false, MaxLives = 10 }
        };
        var pack = new GameData(lockstep: _data).GetPack("emerald")!;

        var initial = new ParsedSave
        {
            GameVersion = "E",
            Generation = 3,
            FileHash = "s1",
            Pokemon =
            [
                new ParsedPokemon { Fingerprint = "fp-1", SpeciesId = 258, SpeciesName = "Mudkip", IsParty = true, CurrentHp = 20, MaxHp = 20, Level = 5, MetLocationId = 0, MetLocationName = "Littleroot" }
            ]
        };
        SaveDiffEngine.ApplySnapshot(run, initial, pack, _data);

        // Snapshot containing duplicate fingerprint + wiped 0 HP should not crash
        var second = new ParsedSave
        {
            GameVersion = "E",
            Generation = 3,
            FileHash = "s2",
            Pokemon =
            [
                new ParsedPokemon { Fingerprint = "fp-1", SpeciesId = 258, SpeciesName = "Mudkip", IsParty = true, CurrentHp = 0, MaxHp = 20, Level = 5 },
                new ParsedPokemon { Fingerprint = "fp-1", SpeciesId = 258, SpeciesName = "Mudkip", IsParty = false, BoxIndex = 0, CurrentHp = 0, MaxHp = 20, Level = 5 }
            ]
        };
        var events = SaveDiffEngine.ApplySnapshot(run, second, pack, _data);
        var faint = events.FirstOrDefault(e => e.EventType == "FaintDetected");
        Assert.NotNull(faint);

        Assert.True(SaveDiffEngine.ResolveEvent(run, faint!.Id, "mark_dead", "Critical hit", "Route 102", lockstepData: _data));

        // Third snapshot with zero living mons emits RunWipeDetected
        var wipeEvents = SaveDiffEngine.ApplySnapshot(run, second, pack, _data);
        var wipeEv = wipeEvents.FirstOrDefault(e => e.EventType == "RunWipeDetected");
        Assert.NotNull(wipeEv);

        Assert.True(SaveDiffEngine.ResolveEvent(run, wipeEv!.Id, "mark_run_lost", null, null, lockstepData: _data));
        Assert.Equal("Lost", run.Outcome);
        Assert.NotNull(run.LostAt);

        // RAM-proposed catch + badge resolution without existing TrackedPokemon
        var catchEv = new DiffEvent
        {
            EventType = "ProposeCatch",
            Message = "Caught Wurmple",
            SpeciesId = 265,
            SpeciesName = "Wurmple",
            SyncKey = "deadbeef-00010002",
            RequiresAction = true
        };
        run.DiffEvents.Add(catchEv);
        var routeId = run.Encounters.First(e => e.Status == "Pending").LocationId;
        Assert.True(SaveDiffEngine.ResolveEvent(run, catchEv.Id, "confirm_catch", null, null, routeId: routeId, lockstepData: _data));
        Assert.Contains(run.Pokemon, p => p.GameKey == "deadbeef-00010002" && p.SpeciesId == 265);

        var capId = _data.GetLevelCaps("emerald").First(c => c.Badge is not null).Id;
        var badgeEv = new DiffEvent
        {
            EventType = "ProposeBadge",
            Message = "Defeated Roxanne?",
            BossId = $"ls-{capId}",
            RequiresAction = true
        };
        run.DiffEvents.Add(badgeEv);
        Assert.True(SaveDiffEngine.ResolveEvent(run, badgeEv.Id, "confirm_badge", null, null, lockstepData: _data));
        Assert.True(run.BadgesCount >= 1);
    }
}
