using NuzTracker.Api;

namespace NuzTracker.Tests;

public class PokedexTests
{
    [Fact]
    public void GetAllNatures_Returns25WithCorrectStatModifiers()
    {
        var natures = PokedexService.GetAllNatures();
        Assert.Equal(25, natures.Count);

        var adamant = natures.First(n => n.Name == "Adamant");
        Assert.Equal("Atk", adamant.IncreasedStat);
        Assert.Equal("SpA", adamant.DecreasedStat);
        Assert.False(adamant.IsNeutral);

        var jolly = natures.First(n => n.Name == "Jolly");
        Assert.Equal("Spe", jolly.IncreasedStat);
        Assert.Equal("SpA", jolly.DecreasedStat);

        var modest = natures.First(n => n.Name == "Modest");
        Assert.Equal("SpA", modest.IncreasedStat);
        Assert.Equal("Atk", modest.DecreasedStat);

        var hardy = natures.First(n => n.Name == "Hardy");
        Assert.True(hardy.IsNeutral);
        Assert.Null(hardy.IncreasedStat);
    }

    [Fact]
    public void GetSpeciesDetail_MudkipGen3_ReturnsStatsMovesTMsAndEvolution()
    {
        var detail = PokedexService.GetSpeciesDetail(258, 0, "E");
        Assert.NotNull(detail);
        Assert.Equal("Mudkip", detail.Name);
        Assert.Equal(3, detail.Generation);
        Assert.Equal(50, detail.BaseStats.Hp);
        Assert.Equal(70, detail.BaseStats.Atk);
        Assert.Equal(310, detail.BaseStats.Bst);
        Assert.Contains(detail.LevelUpMoves, m => m.Move == "Water Gun");
        Assert.Contains("Ice Beam", detail.TmMoves);
        Assert.Contains(detail.EvolvesTo, e => e.SpeciesName == "Marshtomp" && e.Level == 16);
    }

    [Fact]
    public void GetSpeciesDetail_EeveeGen9_ReturnsBranchingEvolutionsAndTms()
    {
        var detail = PokedexService.GetSpeciesDetail(133, 0, "SV");
        Assert.NotNull(detail);
        Assert.Equal("Eevee", detail.Name);
        Assert.Equal(9, detail.Generation);
        Assert.True(detail.EvolvesTo.Count >= 8);
        Assert.Contains(detail.EvolvesTo, e => e.SpeciesName == "Vaporeon" && e.Condition.Contains("Water Stone"));
        Assert.NotEmpty(detail.TmMoves);
    }

    [Fact]
    public void GetSpeciesDetail_Swampert_ReturnsFullEvolutionChainAndSplitGenMovesets()
    {
        var detail = PokedexService.GetSpeciesDetail(260, 0, "E", "Pt", "SL");
        Assert.NotNull(detail);
        Assert.Equal(3, detail.Generation);
        Assert.Equal(4, detail.LevelUpGeneration);
        Assert.Equal(9, detail.TmGeneration);
        Assert.Equal(["Mudkip", "Marshtomp", "Swampert"], detail.EvolutionChain.Select(n => n.SpeciesName).ToArray());
        Assert.Contains(detail.TmMoves, m => m == "Liquidation" || m == "Surf");
    }

    [Fact]
    public void EncounterTableService_PlatinumRoute201_ReturnsWildEncounters()
    {
        var table = EncounterTableService.GetRouteEncounters("Pt", 16);
        Assert.Equal("Route 201", table.LocationName);
        Assert.Contains(table.Slots, s => s.SpeciesName == "Starly");
        Assert.Contains(table.Slots, s => s.SpeciesName == "Bidoof");
    }
}
