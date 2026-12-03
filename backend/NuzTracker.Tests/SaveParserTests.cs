using NuzTracker.Api;
using PKHeX.Core;

namespace NuzTracker.Tests;

public class SaveParserTests
{
    [Fact]
    public void Parse_Gen3Emerald_ExtractsTrainerBadgesPartyAndBox()
    {
        var sav = new SAV3E
        {
            OT = "Brendan",
            Badges = 0b0000_0111 // 3 badges
        };

        var mudkip = new PK3
        {
            Species = 258, // Mudkip
            Nickname = "Kippy",
            CurrentLevel = 12,
            MetLocation = 16, // Route 101 in Gen 3
            MetLevel = 5,
            IV_HP = 31,
            IV_ATK = 28,
            IV_SPE = 15,
            EV_ATK = 24,
            Move1 = 33, // Tackle
            Move2 = 55, // Water Gun
            PID = 0x12345678,
            ID32 = 12345
        };
        mudkip.SetStats(mudkip.GetStats(sav.Personal[258]));
        mudkip.Stat_HPCurrent = 30;
        sav.SetPartySlotAtIndex(mudkip, 0);

        var zigzagoon = new PK3
        {
            Species = 263, // Zigzagoon
            Nickname = "Ziggy",
            CurrentLevel = 4,
            MetLocation = 17,
            MetLevel = 3,
            PID = 0xABCDEF01,
            ID32 = 12345
        };
        sav.SetBoxSlotAtIndex(zigzagoon, 0, 0);

        var parsed = SaveParser.Parse(sav, "test-hash");

        Assert.Equal("E", parsed.GameVersion);
        Assert.Equal(3, parsed.Generation);
        Assert.Equal("Brendan", parsed.TrainerName);
        Assert.Equal(3, parsed.BadgesCount);
        Assert.Equal(2, parsed.Pokemon.Count);

        var p0 = parsed.Pokemon[0];
        Assert.True(p0.IsParty);
        Assert.Equal("Mudkip", p0.SpeciesName);
        Assert.Equal("Kippy", p0.Nickname);
        Assert.Equal(12, p0.Level);
        Assert.Equal(30, p0.CurrentHp);
        Assert.Equal(31, p0.Ivs[0]);
        Assert.Equal(24, p0.Evs[1]);
        Assert.Contains("Water Gun", p0.Moves);
        Assert.NotEmpty(p0.Fingerprint);

        var p1 = parsed.Pokemon[1];
        Assert.False(p1.IsParty);
        Assert.Equal(0, p1.BoxIndex);
        Assert.Equal("Zigzagoon", p1.SpeciesName);
    }

    [Fact]
    public void Parse_Gen5BytesRoundTrip_DetectsAndExtractsSave()
    {
        var sav = new SAV5B2W2 { OT = "Nate" };
        var snivy = new PK5 { Species = 495, CurrentLevel = 10, MetLocation = 1, MetLevel = 5, PID = 0x11112222 };
        sav.SetBoxSlotAtIndex(snivy, 0, 0);

        var parsed = SaveParser.Parse(sav.Write().ToArray(), "b2w2.sav");
        Assert.Equal(5, parsed.Generation);
        Assert.Equal("Nate", parsed.TrainerName);
        Assert.Single(parsed.Pokemon);
        Assert.Equal("Snivy", parsed.Pokemon[0].SpeciesName);
    }

    [Theory]
    [InlineData(4)]
    [InlineData(5)]
    [InlineData(7)]
    [InlineData(8)]
    [InlineData(9)]
    public void Parse_Gen4ToGen9_DetectsGenerationAndPokemon(int gen)
    {
        SaveFile sav = gen switch
        {
            4 => new SAV4Pt { OT = "Lucas" },
            5 => new SAV5B2W2 { OT = "Nate" },
            7 => new SAV7USUM { OT = "Elio" },
            8 => new SAV8SWSH { OT = "Victor" },
            9 => new SAV9SV { OT = "Florian" },
            _ => throw new ArgumentOutOfRangeException(nameof(gen))
        };

        PKM pkm = gen switch
        {
            4 => new PK4 { Species = 387, CurrentLevel = 10, MetLocation = 1, MetLevel = 5, PID = 0x11112222 },
            5 => new PK5 { Species = 495, CurrentLevel = 10, MetLocation = 1, MetLevel = 5, PID = 0x11112222 },
            7 => new PK7 { Species = 722, CurrentLevel = 10, MetLocation = 6, MetLevel = 5, PID = 0x11112222 },
            8 => new PK8 { Species = 810, CurrentLevel = 10, MetLocation = 6, MetLevel = 5, PID = 0x11112222 },
            9 => new PK9 { Species = 906, CurrentLevel = 10, MetLocation = 6, MetLevel = 5, PID = 0x11112222 },
            _ => throw new ArgumentOutOfRangeException(nameof(gen))
        };
        sav.SetBoxSlotAtIndex(pkm, 0, 0);

        var parsed = SaveParser.Parse(sav, "test-hash");
        Assert.Equal(gen, parsed.Generation);
        Assert.Single(parsed.Pokemon);
        Assert.Equal(pkm.Species, parsed.Pokemon[0].SpeciesId);
    }

    [Fact]
    public void Parse_InvalidBytes_ThrowsInvalidDataException()
    {
        Assert.Throws<InvalidDataException>(() => SaveParser.Parse([1, 2, 3, 4], "bad.sav"));
    }
}
