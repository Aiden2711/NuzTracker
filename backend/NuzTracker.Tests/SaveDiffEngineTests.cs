using NuzTracker.Api;

namespace NuzTracker.Tests;

public class SaveDiffEngineTests
{
    private static ParsedPokemon MakeMon(string fp, int speciesId, string species, bool isParty = true, int hp = 30, int level = 12, int? box = null, int metLoc = 16, string line = "line:258") => new()
    {
        Fingerprint = fp,
        SpeciesId = speciesId,
        SpeciesName = species,
        Nickname = species,
        Level = level,
        CurrentHp = hp,
        MaxHp = 30,
        IsParty = isParty,
        BoxIndex = box,
        MetLocationId = metLoc,
        MetLocationName = $"Route {metLoc}",
        EvolutionLineKey = line,
        Types = ["Water"]
    };

    [Fact]
    public void ApplySnapshot_DetectsFaintEvolutionBadgesLevelCapAndDupes()
    {
        var run = new Run
        {
            GameVersion = "E",
            Generation = 3,
            Ruleset = new Ruleset { DupesClause = true, LevelCaps = true, GraveyardBoxIndex = 13 }
        };
        var pack = new GameData().GetPack("E");

        // Initial import: Mudkip Lv.12 at Route 16
        var initial = new ParsedSave
        {
            GameVersion = "E",
            Generation = 3,
            BadgesCount = 0,
            FileHash = "h1",
            Pokemon = [MakeMon("fp-1", 258, "Mudkip", isParty: true, hp: 30, level: 12, metLoc: 16, line: "line:258")],
            Locations = [(16, "Route 101"), (17, "Route 102")]
        };
        SaveDiffEngine.ApplySnapshot(run, initial, pack);
        Assert.Single(run.Pokemon);
        Assert.Equal("Caught", run.Encounters.First(e => e.LocationId == 16).Status);

        // Second sync: Mudkip evolved into Marshtomp, Lv.16 (> Roxanne cap 15), 0 HP, +1 badge, +dupe Mudkip
        var second = new ParsedSave
        {
            GameVersion = "E",
            Generation = 3,
            BadgesCount = 0, // still 0 -> cap is 15
            FileHash = "h2",
            Pokemon =
            [
                MakeMon("fp-1", 259, "Marshtomp", isParty: true, hp: 0, level: 16, metLoc: 16, line: "line:258"),
                MakeMon("fp-2", 258, "Mudkip", isParty: false, hp: 20, level: 5, box: 13, metLoc: 17, line: "line:258")
            ]
        };
        var events = SaveDiffEngine.ApplySnapshot(run, second, pack);

        Assert.Contains(events, e => e.EventType == "FaintDetected" && e.RequiresAction);
        Assert.Contains(events, e => e.EventType == "EvolutionDetected");
        Assert.Contains(events, e => e.EventType == "LevelCapWarning");
        Assert.Contains(events, e => e.EventType == "NewCatchDetected" && e.IsDupe);

        // Resolve faint -> Dead
        var faint = events.First(e => e.EventType == "FaintDetected");
        Assert.True(SaveDiffEngine.ResolveEvent(run, faint.Id, "mark_dead", "Crit Rock Tomb", "Rustboro Gym"));
        Assert.Equal("Dead", run.Pokemon.First(p => p.Id == faint.PokemonId).Status);
        Assert.Equal("Crit Rock Tomb", run.Pokemon.First(p => p.Id == faint.PokemonId).DeathCause);
    }

    [Fact]
    public void ApplySnapshot_DetectsMissingPokemonAndGraveyardBoxMove()
    {
        var run = new Run
        {
            GameVersion = "E",
            Generation = 3,
            Ruleset = new Ruleset { GraveyardBoxIndex = 13 }
        };

        var s1 = new ParsedSave
        {
            GameVersion = "E",
            Generation = 3,
            FileHash = "h1",
            Pokemon =
            [
                MakeMon("fp-a", 258, "Mudkip", isParty: true, hp: 30),
                MakeMon("fp-b", 263, "Zigzagoon", isParty: false, box: 0)
            ]
        };
        SaveDiffEngine.ApplySnapshot(run, s1, null);

        var s2 = new ParsedSave
        {
            GameVersion = "E",
            Generation = 3,
            FileHash = "h2",
            Pokemon =
            [
                MakeMon("fp-a", 258, "Mudkip", isParty: false, box: 13)
                // fp-b missing
            ]
        };
        var events = SaveDiffEngine.ApplySnapshot(run, s2, null);

        Assert.Contains(events, e => e.EventType == "MovedToGraveBox" && e.RequiresAction);
        Assert.Contains(events, e => e.EventType == "PokemonMissing" && e.RequiresAction);
    }
}
