using PKHeX.Core;

namespace NuzTracker.Api;

public sealed record NatureInfo(string Name, string? IncreasedStat, string? DecreasedStat, bool IsNeutral, string Summary);
public sealed record BaseStats(int Hp, int Atk, int Def, int SpA, int SpD, int Spe, int Bst);
public sealed record SpeciesSummary(int SpeciesId, string Name, string[] Types, BaseStats BaseStats);
public sealed record LevelUpMove(int Level, string Move);
public sealed record EvolutionLink(int SpeciesId, string SpeciesName, byte Form, string Method, int Level, string Condition);
public sealed record EvolutionStageNode(int SpeciesId, string SpeciesName, byte Form, int Stage, int? FromSpeciesId, string Condition);

public sealed record SpeciesDetail(
    int SpeciesId,
    string Name,
    byte Form,
    string GameVersion,
    int Generation,
    string LevelUpGameVersion,
    int LevelUpGeneration,
    string TmGameVersion,
    int TmGeneration,
    string[] Types,
    string[] Abilities,
    BaseStats BaseStats,
    List<LevelUpMove> LevelUpMoves,
    List<string> TmMoves,
    EvolutionLink? EvolvesFrom,
    List<EvolutionLink> EvolvesTo,
    List<EvolutionStageNode> EvolutionChain,
    Dictionary<string, double> DefensiveMatchups
);

public static class PokedexService
{
    // NatureAmp uses 0=Atk, 1=Def, 2=Spe, 3=SpA, 4=SpD (verified in PokedexTests)
    private static readonly string[] NatureStatNames = ["Atk", "Def", "Spe", "SpA", "SpD"];
    private static readonly string[] TypeNames =
    [
        "Normal", "Fighting", "Flying", "Poison", "Ground", "Rock", "Bug", "Ghost", "Steel",
        "Fire", "Water", "Grass", "Electric", "Psychic", "Ice", "Dragon", "Dark", "Fairy"
    ];

    public static List<NatureInfo> GetAllNatures()
    {
        var names = GameInfo.Strings.natures;
        var list = new List<NatureInfo>(25);
        for (var i = 0; i < 25; i++)
        {
            var nature = (Nature)i;
            var (up, down) = NatureAmp.GetNatureModification(nature);
            var name = i < names.Length ? names[i] : nature.ToString();
            var isNeutral = up == down;
            var inc = isNeutral || up < 0 || up >= NatureStatNames.Length ? null : NatureStatNames[up];
            var dec = isNeutral || down < 0 || down >= NatureStatNames.Length ? null : NatureStatNames[down];
            var summary = isNeutral ? "Neutral (no stat changes)" : $"+10% {inc} / -10% {dec}";
            list.Add(new NatureInfo(name, inc, dec, isNeutral, summary));
        }
        return list;
    }

    public static GameVersion ResolveVersion(string? version)
    {
        var v = version?.Trim().ToUpperInvariant();
        var mapped = v switch
        {
            null or "" or "SV" => GameVersion.SL,
            "SWSH" => GameVersion.SW,
            "BDSP" => GameVersion.BD,
            "USUM" => GameVersion.US,
            "SM" => GameVersion.SN,
            "ORAS" => GameVersion.OR,
            "XY" => GameVersion.X,
            "B2W2" => GameVersion.B2,
            "BW" => GameVersion.B,
            "HGSS" => GameVersion.HG,
            "DP" => GameVersion.D,
            "FRLG" => GameVersion.FR,
            "RSE" => GameVersion.E,
            _ => Enum.TryParse<GameVersion>(v, true, out var gv) ? gv : GameVersion.SL
        };
        return mapped.GetContextFromSaved() == EntityContext.None ? GameVersion.SL : mapped;
    }

    public static ushort ResolveBaseSpecies(EvolutionTree evoTree, ushort species, byte form)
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

    public static List<SpeciesSummary> ListSpecies(string? version, string? query = null)
    {
        var gv = ResolveVersion(version);
        var personal = PKHeX.Core.GameData.GetPersonal(gv);
        var speciesNames = GameInfo.Strings.specieslist;
        var q = query?.Trim();
        var list = new List<SpeciesSummary>();

        for (ushort id = 1; id <= personal.MaxSpeciesID && id < speciesNames.Length; id++)
        {
            var entry = personal[id];
            if (entry.HP == 0) continue;

            var name = speciesNames[id];
            if (!string.IsNullOrEmpty(q) &&
                !name.Contains(q, StringComparison.OrdinalIgnoreCase) &&
                !id.ToString().Contains(q, StringComparison.OrdinalIgnoreCase))
                continue;

            var stats = new BaseStats(entry.HP, entry.ATK, entry.DEF, entry.SPA, entry.SPD, entry.SPE, entry.GetBaseStatTotal());
            var types = entry.Type1 == entry.Type2
                ? [TypeName(entry.Type1)]
                : new[] { TypeName(entry.Type1), TypeName(entry.Type2) };

            list.Add(new SpeciesSummary(id, name, types, stats));
        }
        return list;
    }

    public static SpeciesDetail? GetSpeciesDetail(ushort speciesId, byte form, string? version, string? levelUpVersion = null, string? tmVersion = null)
    {
        var gv = ResolveVersion(version);
        var lvGv = string.IsNullOrWhiteSpace(levelUpVersion) ? gv : ResolveVersion(levelUpVersion);
        var tmGv = string.IsNullOrWhiteSpace(tmVersion) ? gv : ResolveVersion(tmVersion);
        var personalTable = PKHeX.Core.GameData.GetPersonal(gv);
        if (speciesId == 0 || speciesId > personalTable.MaxSpeciesID) return null;

        var entry = personalTable.GetFormEntry(speciesId, form);
        if (entry.HP == 0) return null;

        var strings = GameInfo.Strings;
        var name = speciesId < strings.specieslist.Length ? strings.specieslist[speciesId] : $"#{speciesId}";
        var stats = new BaseStats(entry.HP, entry.ATK, entry.DEF, entry.SPA, entry.SPD, entry.SPE, entry.GetBaseStatTotal());
        var types = entry.Type1 == entry.Type2
            ? [TypeName(entry.Type1)]
            : new[] { TypeName(entry.Type1), TypeName(entry.Type2) };

        var abilities = new List<string>();
        for (var i = 0; i < entry.AbilityCount; i++)
        {
            var abId = entry.GetAbilityAtIndex(i);
            if (abId > 0 && abId < strings.abilitylist.Length)
            {
                var abName = strings.abilitylist[abId];
                if (!abilities.Contains(abName))
                    abilities.Add(abName);
            }
        }

        // Level-Up + TM/HM/TR movesets (independently overridable by generation)
        var lvSource = PKHeX.Core.GameData.GetLearnSource(lvGv);
        var learnset = lvSource.GetLearnset(speciesId, form);
        var lvMoves = learnset.GetAllMoves();
        var lvLevels = learnset.GetAllLevels();
        var levelUpMoves = new List<LevelUpMove>(lvMoves.Length);
        for (var i = 0; i < lvMoves.Length; i++)
        {
            var mId = lvMoves[i];
            if (mId > 0 && mId < strings.movelist.Length)
                levelUpMoves.Add(new LevelUpMove(lvLevels[i], strings.movelist[mId]));
        }

        var tmSource = PKHeX.Core.GameData.GetLearnSource(tmGv);
        var tmMoves = new List<string>();
        var buf = new bool[strings.movelist.Length];
        var dummy = CreateDummyPkm(tmGv, speciesId, form);
        var evoCriteria = new EvoCriteria { Species = speciesId, Form = form, LevelMax = 100 };
        tmSource.GetAllMoves(buf, dummy, evoCriteria, MoveSourceType.AllMachines);
        for (var i = 1; i < buf.Length; i++)
        {
            if (buf[i])
                tmMoves.Add(strings.movelist[i]);
        }
        tmMoves.Sort(StringComparer.Ordinal);

        // Evolution chain (immediate + full family)
        var ctx = gv.GetContextFromSaved();
        var evoTree = EvolutionTree.GetEvolutionTree(ctx);
        var prev = evoTree.Reverse.GetReverse(speciesId, form).First;
        EvolutionLink? evolvesFrom = null;
        if (prev.Species > 0 && prev.Species != speciesId && prev.Species < strings.specieslist.Length)
        {
            evolvesFrom = new EvolutionLink(prev.Species, strings.specieslist[prev.Species], prev.Form, "Pre-evolution", 0, "Pre-evolution");
        }

        var forward = evoTree.Forward.GetForward(speciesId, form).Span;
        var evolvesTo = new List<EvolutionLink>(forward.Length);
        foreach (var evo in forward)
        {
            if (evo.Species == 0 || evo.Species >= strings.specieslist.Length) continue;
            var targetName = strings.specieslist[evo.Species];
            var condition = FormatEvolutionCondition(evo, strings);
            evolvesTo.Add(new EvolutionLink(evo.Species, targetName, evo.Form, evo.Method.ToString(), evo.Level, condition));
        }

        var fullChain = BuildFullEvolutionChain(evoTree, speciesId, form, strings);
        var gen = gv.Generation;
        var activeTypes = gen <= 5 ? TypeChart.AllTypes.Where(t => t != "Fairy") : TypeChart.AllTypes;
        var defensive = activeTypes.ToDictionary(
            atk => atk,
            atk => types.Distinct().Aggregate(1.0, (acc, def) => acc * TypeChart.Multiplier(atk, def, gen))
        );

        return new SpeciesDetail(
            speciesId,
            name,
            form,
            gv.ToString(),
            gen,
            lvGv.ToString(),
            lvGv.Generation,
            tmGv.ToString(),
            tmGv.Generation,
            types,
            [.. abilities],
            stats,
            levelUpMoves,
            tmMoves,
            evolvesFrom,
            evolvesTo,
            fullChain,
            defensive
        );
    }

    private static List<EvolutionStageNode> BuildFullEvolutionChain(EvolutionTree evoTree, ushort speciesId, byte form, GameStrings strings)
    {
        var root = (Species: speciesId, Form: form);
        for (var i = 0; i < 4; i++)
        {
            var prev = evoTree.Reverse.GetReverse(root.Species, root.Form).First;
            if (prev.Species == 0 || prev.Species == root.Species) break;
            root = (prev.Species, prev.Form);
        }

        var nodes = new List<EvolutionStageNode>();
        var visited = new HashSet<(ushort, byte)>();
        var queue = new Queue<(ushort Species, byte Form, int Stage, int? FromId, string Condition)>();
        queue.Enqueue((root.Species, root.Form, 0, null, "Base"));

        while (queue.Count > 0)
        {
            var (sp, fm, stage, fromId, cond) = queue.Dequeue();
            if (!visited.Add((sp, fm)) || sp == 0 || sp >= strings.specieslist.Length) continue;
            nodes.Add(new EvolutionStageNode(sp, strings.specieslist[sp], fm, stage, fromId, cond));

            foreach (var evo in evoTree.Forward.GetForward(sp, fm).Span)
            {
                if (evo.Species == 0 || evo.Species >= strings.specieslist.Length) continue;
                queue.Enqueue((evo.Species, evo.Form, stage + 1, sp, FormatEvolutionCondition(evo, strings)));
            }
        }
        return nodes;
    }

    public static List<string> GetGameLearnMoves(int speciesId, byte form, string version)
    {
        var gv = ResolveVersion(version);
        var personal = PKHeX.Core.GameData.GetPersonal(gv);
        if (speciesId <= 0 || speciesId > personal.MaxSpeciesID || !personal.IsPresentInGame((ushort)speciesId, form))
            return [];

        var species = (ushort)speciesId;
        var source = PKHeX.Core.GameData.GetLearnSource(gv);
        var tree = EvolutionTree.GetEvolutionTree(gv.GetContextFromSaved());
        var names = GameInfo.Strings.movelist;
        var moves = new bool[names.Length];
        var dummy = CreateDummyPkm(gv, species, form);
        while (true)
        {
            source.GetAllMoves(moves, dummy, new EvoCriteria { Species = species, Form = form, LevelMax = 100 });
            var prev = tree.Reverse.GetReverse(species, form).First;
            if (prev.Species == 0 || prev.Species == species || !personal.IsPresentInGame(prev.Species, prev.Form))
                break;
            (species, form) = (prev.Species, prev.Form);
        }
        if (source is IEggSource eggs)
        {
            foreach (var move in eggs.GetEggMoves(species, form))
                moves[move] = true;
        }
        return Enumerable.Range(1, names.Length - 1).Where(i => moves[i]).Select(i => names[i]).ToList();
    }

    public static int GetGameGeneration(string version) => ResolveVersion(version).Generation;

    private static PKM CreateDummyPkm(GameVersion gv, ushort speciesId, byte form)
    {
        var pkm = EntityBlank.GetBlank(gv.GetContextFromSaved());
        pkm.Species = speciesId;
        pkm.Form = form;
        return pkm;
    }

    private static string FormatEvolutionCondition(EvolutionMethod evo, GameStrings strings)
    {
        var methodName = evo.Method.ToString();
        if (evo.Level > 0)
            return methodName == "LevelUp" ? $"Level {evo.Level}" : $"Lv.{evo.Level} ({methodName})";

        if (methodName.Contains("Stone", StringComparison.OrdinalIgnoreCase) ||
            methodName.Contains("Item", StringComparison.OrdinalIgnoreCase))
        {
            var item = evo.Argument > 0 && evo.Argument < strings.itemlist.Length ? strings.itemlist[evo.Argument] : null;
            return item is not null ? $"Use / Hold {item}" : methodName;
        }

        if (methodName.Contains("KnowMove", StringComparison.OrdinalIgnoreCase))
        {
            var move = evo.Argument > 0 && evo.Argument < strings.movelist.Length ? strings.movelist[evo.Argument] : null;
            return move is not null ? $"Level up knowing {move}" : methodName;
        }

        if (methodName.Contains("Friendship", StringComparison.OrdinalIgnoreCase))
            return "High Friendship";

        if (methodName.Contains("Trade", StringComparison.OrdinalIgnoreCase))
            return "Trade";

        return methodName;
    }

    private static string TypeName(byte typeId) =>
        typeId < TypeNames.Length ? TypeNames[typeId] : "Normal";
}
