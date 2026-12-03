using System.Numerics;
using System.Security.Cryptography;
using PKHeX.Core;

namespace NuzTracker.Api;

public static class SaveParser
{
    private static readonly string[] TypeNames =
    [
        "Normal", "Fighting", "Flying", "Poison", "Ground", "Rock", "Bug", "Ghost", "Steel",
        "Fire", "Water", "Grass", "Electric", "Psychic", "Ice", "Dragon", "Dark", "Fairy"
    ];

    private static readonly uint[] SvGymClearKeys =
    [
        0x8485AC3Au, // Bug (Cortondo)
        0x26216312u, // Grass (Artazon)
        0x815F4601u, // Electric (Levincia)
        0x16452421u, // Water (Cascarrafa)
        0x9457390Du, // Normal (Medali)
        0x1C5C88A5u, // Ghost (Montenevera)
        0xD0249A05u, // Psychic (Alfornada)
        0x0A9299BCu, // Ice (Glaseado)
    ];

    public static ParsedSave Parse(byte[] data, string? fileName = null)
    {
        var sav = SaveUtil.GetSaveFile(data)
            ?? throw new InvalidDataException($"Unsupported or corrupted save file{(fileName is not null ? $": {fileName}" : "")}.");

        var hash = Convert.ToHexString(SHA256.HashData(data));
        return Parse(sav, hash);
    }

    public static ParsedSave Parse(SaveFile sav, string fileHash)
    {
        var strings = GameInfo.Strings;
        var evoTree = EvolutionTree.GetEvolutionTree(sav.Context);

        var pokemon = new List<ParsedPokemon>();

        // Party
        var party = sav.PartyData;
        for (var i = 0; i < party.Count; i++)
        {
            var pkm = party[i];
            if (pkm.Species == 0 || pkm.IsEgg) continue;
            pokemon.Add(MapPokemon(pkm, sav, strings, evoTree, isParty: true, boxIndex: null, slotIndex: i));
        }

        // PC Boxes
        for (var box = 0; box < sav.BoxCount; box++)
        {
            var boxData = sav.GetBoxData(box);
            for (var slot = 0; slot < boxData.Length; slot++)
            {
                var pkm = boxData[slot];
                if (pkm.Species == 0 || pkm.IsEgg) continue;
                pokemon.Add(MapPokemon(pkm, sav, strings, evoTree, isParty: false, boxIndex: box, slotIndex: slot));
            }
        }

        return new ParsedSave
        {
            GameVersion = sav.Version.ToString(),
            GameTitle = $"Pokémon {sav.Version}",
            Generation = sav.Generation,
            TrainerName = sav.OT,
            BadgesCount = ExtractBadgesCount(sav),
            PlayTime = $"{sav.PlayedHours}:{sav.PlayedMinutes:D2}",
            FileHash = fileHash,
            Pokemon = pokemon,
            Locations = GetLocationList(sav.Version, sav.Context, sav.Generation)
        };
    }

    public static List<(int LocationId, string LocationName)> GetLocationList(GameVersion version, EntityContext context, byte generation)
    {
        var list = GameInfo.GetLocationList(version, context, false);
        return list
            .Where(l => l.Value > 0 && !string.IsNullOrWhiteSpace(l.Text) && !l.Text.StartsWith("---"))
            .GroupBy(l => l.Value)
            .Select(g => (LocationId: g.Key, LocationName: g.First().Text))
            .ToList();
    }

    private static ParsedPokemon MapPokemon(
        PKM pkm,
        SaveFile sav,
        GameStrings strings,
        EvolutionTree evoTree,
        bool isParty,
        int? boxIndex,
        int slotIndex)
    {
        var speciesName = pkm.Species < strings.specieslist.Length ? strings.specieslist[pkm.Species] : $"#{pkm.Species}";
        var natureName = (int)pkm.Nature < strings.natures.Length ? strings.natures[(int)pkm.Nature] : "";
        var abilityName = pkm.Ability < strings.abilitylist.Length ? strings.abilitylist[pkm.Ability] : "";
        var heldItem = pkm.HeldItem > 0 && pkm.HeldItem < strings.itemlist.Length ? strings.itemlist[pkm.HeldItem] : null;
        var ballName = pkm.Ball < strings.balllist.Length ? strings.balllist[pkm.Ball] : "Poké Ball";

        var moves = new[] { pkm.Move1, pkm.Move2, pkm.Move3, pkm.Move4 }
            .Where(m => m > 0 && m < strings.movelist.Length)
            .Select(m => strings.movelist[m])
            .ToArray();

        var personal = sav.Personal.GetFormEntry(pkm.Species, pkm.Form);
        var types = personal.Type1 == personal.Type2
            ? [TypeName(personal.Type1)]
            : new[] { TypeName(personal.Type1), TypeName(personal.Type2) };

        var metName = GameInfo.GetLocationName(false, pkm.MetLocation, sav.Generation, sav.Generation, sav.Version);
        if (string.IsNullOrWhiteSpace(metName)) metName = $"Location #{pkm.MetLocation}";

        var baseSpecies = ResolveBaseEvolutionSpecies(evoTree, pkm.Species, pkm.Form);

        return new ParsedPokemon
        {
            Fingerprint = $"{pkm.EncryptionConstant:X8}-{pkm.PID:X8}-{pkm.ID32:X8}-{pkm.MetLocation}-{pkm.MetLevel}",
            GameKey = $"{pkm.PID:x8}-{pkm.ID32:x8}",
            SpeciesId = pkm.Species,
            SpeciesName = speciesName,
            Nickname = pkm.Nickname,
            Form = pkm.Form,
            Level = pkm.CurrentLevel,
            CurrentHp = isParty ? pkm.Stat_HPCurrent : pkm.Stat_HPMax,
            MaxHp = pkm.Stat_HPMax,
            IsParty = isParty,
            BoxIndex = boxIndex,
            SlotIndex = slotIndex,
            MetLocationId = pkm.MetLocation,
            MetLocationName = metName,
            Nature = natureName,
            Ability = abilityName,
            HeldItem = heldItem,
            Moves = moves,
            Ivs = [pkm.IV_HP, pkm.IV_ATK, pkm.IV_DEF, pkm.IV_SPA, pkm.IV_SPD, pkm.IV_SPE],
            Evs = [pkm.EV_HP, pkm.EV_ATK, pkm.EV_DEF, pkm.EV_SPA, pkm.EV_SPD, pkm.EV_SPE],
            Types = types,
            IsShiny = pkm.IsShiny,
            Gender = pkm.Gender switch { 0 => "Male", 1 => "Female", _ => "Genderless" },
            Ball = ballName,
            EvolutionLineKey = $"line:{baseSpecies}"
        };
    }

    private static ushort ResolveBaseEvolutionSpecies(EvolutionTree evoTree, ushort species, byte form)
    {
        var current = (Species: species, Form: form);
        for (var i = 0; i < 4; i++)
        {
            var prev = evoTree.Reverse.GetReverse(current.Species, current.Form).First;
            if (prev.Species == 0 || prev.Species == current.Species) break;
            current = (prev.Species, prev.Form);
        }
        return current.Species;
    }

    public static int ExtractBadgesCount(SaveFile sav) => sav switch
    {
        SAV1 s => BitOperations.PopCount((uint)s.Badges),
        SAV2 s => BitOperations.PopCount((uint)s.Badges),
        SAV3 s => BitOperations.PopCount((uint)s.Badges),
        SAV4 s => BitOperations.PopCount((uint)s.Badges),
        SAV5 s => BitOperations.PopCount((uint)s.Misc.Badges),
        SAV6XY s => BitOperations.PopCount((uint)s.Badges),
        SAV6AO s => BitOperations.PopCount((uint)s.Badges),
        SAV7SM s => Math.Min(8, BitOperations.PopCount(s.Misc.Stamps)),
        SAV7USUM s => Math.Min(8, BitOperations.PopCount(s.Misc.Stamps)),
        SAV8SWSH s => BitOperations.PopCount((uint)s.Badges),
        SAV8BS s => s.FlagWork.BadgeCount(),
        SAV9SV s => CountSvBadges(s),
        _ => 0
    };

    private static int CountSvBadges(SAV9SV sav)
    {
        var count = 0;
        foreach (var key in SvGymClearKeys)
        {
            if (sav.Accessor.TryGetBlock(key, out var block) && block.Type == SCTypeCode.Bool2)
                count++;
        }
        return count;
    }

    private static string TypeName(byte typeId) =>
        typeId < TypeNames.Length ? TypeNames[typeId] : "Normal";
}
