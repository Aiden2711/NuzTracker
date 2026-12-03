using NuzTracker.Api;

namespace NuzTracker.Tests;

public class StrategyTests
{
    [Fact]
    public void ShowdownExporter_FormatsCompleteSet()
    {
        var mon = new TrackedPokemon
        {
            SpeciesName = "Garchomp",
            Nickname = "Chompy",
            Gender = "Male",
            HeldItem = "Yache Berry",
            Ability = "Rough Skin",
            Level = 48,
            Nature = "Jolly",
            Evs = [4, 252, 0, 0, 0, 252],
            Ivs = [31, 31, 31, 12, 31, 31],
            Moves = ["Earthquake", "Dragon Claw", "Swords Dance", "Crunch"]
        };

        var text = ShowdownExporter.Export([mon]);
        Assert.Contains("Chompy (Garchomp) (M) @ Yache Berry", text);
        Assert.Contains("Ability: Rough Skin", text);
        Assert.Contains("EVs: 4 HP / 252 Atk / 252 Spe", text);
        Assert.Contains("Jolly Nature", text);
        Assert.Contains("IVs: 12 SpA", text);
        Assert.Contains("- Earthquake", text);
    }

    [Fact]
    public void TypeChart_RespectsGen5VsGen6SteelChanges()
    {
        Assert.Equal(0.5, TypeChart.Multiplier("Ghost", "Steel", 5));
        Assert.Equal(1.0, TypeChart.Multiplier("Ghost", "Steel", 6));

        var gen3 = TypeChart.Analyze([new TrackedPokemon { Id = "swampert", Types = ["Water", "Ground"] }], 3);
        var grassRow = gen3.Defensive.First(r => r.Type == "Grass");
        Assert.Equal(1, grassRow.Weak4x);
        Assert.Equal(new TypeCoverageMember("swampert", 4), Assert.Single(grassRow.Members));
        Assert.Equal(new TypeCoverageMember("swampert", 0), Assert.Single(gen3.Defensive.First(r => r.Type == "Electric").Members));
        Assert.DoesNotContain(gen3.Defensive, r => r.Type == "Fairy");
    }

    [Fact]
    public void BossMatchupAnalyzer_IdentifiesAnswersAndSpeedAdvantage()
    {
        var pack = new GameData().GetPack("Pt")!;
        var roark = pack.Bosses.First(b => b.Id == "roark");
        var turtwig = new TrackedPokemon
        {
            Id = "t1",
            SpeciesId = 387,
            SpeciesName = "Turtwig",
            Nickname = "Twiggy",
            Level = 14,
            Types = ["Grass"],
            Nature = "Adamant",
            Ivs = [20, 20, 20, 20, 20, 20],
            Evs = new int[6]
        };

        var result = BossMatchupAnalyzer.Analyze(roark, [turtwig], "Pt", 4);
        Assert.Equal(100, result.ReadinessScore);
        Assert.All(result.Breakdown, b => Assert.NotEmpty(b.OffensiveAnswers));
    }

    [Fact]
    public void DamageCalculator_ComputesStabSuperEffectiveOhko()
    {
        var pack = new GameData().GetPack("Pt")!;
        var roark = pack.Bosses.First(b => b.Id == "roark");
        var turtwig = new TrackedPokemon
        {
            Id = "t1",
            SpeciesId = 387,
            SpeciesName = "Turtwig",
            Level = 14,
            MaxHp = 45,
            Types = ["Grass"],
            Nature = "Adamant",
            Ivs = [20, 25, 20, 20, 20, 20],
            Evs = new int[6]
        };
        var run = new Run { GameVersion = "Pt", Generation = 4, Pokemon = [turtwig] };
        var res = DamageCalculator.Calculate(run, roark, new DamageCalcRequest(
            "t1", "roark", 0, true, "Razor Leaf", 55, "Physical", "Grass"
        ));

        Assert.True(res.IsStab);
        Assert.Equal(4.0, res.TypeEffectiveness);
        Assert.True(res.MinDamage > 0);
        Assert.True(res.MaxDamage >= res.MinDamage);
        Assert.Equal("Guaranteed OHKO", res.KoText);
    }
}
