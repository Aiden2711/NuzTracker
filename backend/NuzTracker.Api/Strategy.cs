using System.Text;
using PKHeX.Core;

namespace NuzTracker.Api;

public static class ShowdownExporter
{
    public static string Export(IEnumerable<TrackedPokemon> pokemon) =>
        string.Join("\n\n", pokemon.Select(ExportOne));

    public static string ExportOne(TrackedPokemon p)
    {
        var sb = new StringBuilder();
        var genderTag = p.Gender switch { "Male" => " (M)", "Female" => " (F)", _ => "" };
        var hasNick = !string.IsNullOrWhiteSpace(p.Nickname) &&
                      !string.Equals(p.Nickname, p.SpeciesName, StringComparison.OrdinalIgnoreCase);
        var namePart = hasNick ? $"{p.Nickname} ({p.SpeciesName})" : p.SpeciesName;
        var itemPart = string.IsNullOrWhiteSpace(p.HeldItem) ? "" : $" @ {p.HeldItem}";
        sb.AppendLine($"{namePart}{genderTag}{itemPart}");

        if (!string.IsNullOrWhiteSpace(p.Ability))
            sb.AppendLine($"Ability: {p.Ability}");

        sb.AppendLine($"Level: {p.Level}");

        if (p.IsShiny)
            sb.AppendLine("Shiny: Yes");

        var statLabels = new[] { "HP", "Atk", "Def", "SpA", "SpD", "Spe" };
        var evParts = p.Evs
            .Select((v, i) => v > 0 ? $"{v} {statLabels[i]}" : null)
            .Where(s => s is not null)
            .ToArray();
        if (evParts.Length > 0)
            sb.AppendLine($"EVs: {string.Join(" / ", evParts)}");

        if (!string.IsNullOrWhiteSpace(p.Nature))
            sb.AppendLine($"{p.Nature} Nature");

        var ivParts = p.Ivs
            .Select((v, i) => v != 31 ? $"{v} {statLabels[i]}" : null)
            .Where(s => s is not null)
            .ToArray();
        if (ivParts.Length > 0)
            sb.AppendLine($"IVs: {string.Join(" / ", ivParts)}");

        foreach (var move in p.Moves.Where(m => !string.IsNullOrWhiteSpace(m)))
            sb.AppendLine($"- {move}");

        return sb.ToString().TrimEnd();
    }
}

public static class TypeChart
{
    public static readonly string[] AllTypes =
    [
        "Normal", "Fire", "Water", "Electric", "Grass", "Ice",
        "Fighting", "Poison", "Ground", "Flying", "Psychic", "Bug",
        "Rock", "Ghost", "Dragon", "Dark", "Steel", "Fairy"
    ];

    // Offensive -> Defensive multiplier (default 1.0)
    private static readonly Dictionary<(string Atk, string Def), double> Chart = new()
    {
        [("Normal", "Rock")] = 0.5, [("Normal", "Steel")] = 0.5, [("Normal", "Ghost")] = 0,
        [("Fire", "Fire")] = 0.5, [("Fire", "Water")] = 0.5, [("Fire", "Grass")] = 2, [("Fire", "Ice")] = 2,
        [("Fire", "Bug")] = 2, [("Fire", "Rock")] = 0.5, [("Fire", "Dragon")] = 0.5, [("Fire", "Steel")] = 2,
        [("Water", "Fire")] = 2, [("Water", "Water")] = 0.5, [("Water", "Grass")] = 0.5, [("Water", "Ground")] = 2,
        [("Water", "Rock")] = 2, [("Water", "Dragon")] = 0.5,
        [("Electric", "Water")] = 2, [("Electric", "Electric")] = 0.5, [("Electric", "Grass")] = 0.5,
        [("Electric", "Ground")] = 0, [("Electric", "Flying")] = 2, [("Electric", "Dragon")] = 0.5,
        [("Grass", "Fire")] = 0.5, [("Grass", "Water")] = 2, [("Grass", "Grass")] = 0.5, [("Grass", "Poison")] = 0.5,
        [("Grass", "Ground")] = 2, [("Grass", "Flying")] = 0.5, [("Grass", "Bug")] = 0.5, [("Grass", "Rock")] = 2,
        [("Grass", "Dragon")] = 0.5, [("Grass", "Steel")] = 0.5,
        [("Ice", "Fire")] = 0.5, [("Ice", "Water")] = 0.5, [("Ice", "Grass")] = 2, [("Ice", "Ice")] = 0.5,
        [("Ice", "Ground")] = 2, [("Ice", "Flying")] = 2, [("Ice", "Dragon")] = 2, [("Ice", "Steel")] = 0.5,
        [("Fighting", "Normal")] = 2, [("Fighting", "Ice")] = 2, [("Fighting", "Poison")] = 0.5,
        [("Fighting", "Flying")] = 0.5, [("Fighting", "Psychic")] = 0.5, [("Fighting", "Bug")] = 0.5,
        [("Fighting", "Rock")] = 2, [("Fighting", "Ghost")] = 0, [("Fighting", "Dark")] = 2,
        [("Fighting", "Steel")] = 2, [("Fighting", "Fairy")] = 0.5,
        [("Poison", "Grass")] = 2, [("Poison", "Poison")] = 0.5, [("Poison", "Ground")] = 0.5,
        [("Poison", "Rock")] = 0.5, [("Poison", "Ghost")] = 0.5, [("Poison", "Steel")] = 0, [("Poison", "Fairy")] = 2,
        [("Ground", "Fire")] = 2, [("Ground", "Electric")] = 2, [("Ground", "Grass")] = 0.5,
        [("Ground", "Poison")] = 2, [("Ground", "Flying")] = 0, [("Ground", "Bug")] = 0.5,
        [("Ground", "Rock")] = 2, [("Ground", "Steel")] = 2,
        [("Flying", "Electric")] = 0.5, [("Flying", "Grass")] = 2, [("Flying", "Fighting")] = 2,
        [("Flying", "Bug")] = 2, [("Flying", "Rock")] = 0.5, [("Flying", "Steel")] = 0.5,
        [("Psychic", "Fighting")] = 2, [("Psychic", "Poison")] = 2, [("Psychic", "Psychic")] = 0.5,
        [("Psychic", "Dark")] = 0, [("Psychic", "Steel")] = 0.5,
        [("Bug", "Fire")] = 0.5, [("Bug", "Grass")] = 2, [("Bug", "Fighting")] = 0.5, [("Bug", "Poison")] = 0.5,
        [("Bug", "Flying")] = 0.5, [("Bug", "Psychic")] = 2, [("Bug", "Ghost")] = 0.5,
        [("Bug", "Dark")] = 2, [("Bug", "Steel")] = 0.5, [("Bug", "Fairy")] = 0.5,
        [("Rock", "Fire")] = 2, [("Rock", "Ice")] = 2, [("Rock", "Fighting")] = 0.5, [("Rock", "Ground")] = 0.5,
        [("Rock", "Flying")] = 2, [("Rock", "Bug")] = 2, [("Rock", "Steel")] = 0.5,
        [("Ghost", "Normal")] = 0, [("Ghost", "Psychic")] = 2, [("Ghost", "Ghost")] = 2, [("Ghost", "Dark")] = 0.5,
        [("Dragon", "Dragon")] = 2, [("Dragon", "Steel")] = 0.5, [("Dragon", "Fairy")] = 0,
        [("Dark", "Fighting")] = 0.5, [("Dark", "Psychic")] = 2, [("Dark", "Ghost")] = 2,
        [("Dark", "Dark")] = 0.5, [("Dark", "Fairy")] = 0.5,
        [("Steel", "Fire")] = 0.5, [("Steel", "Water")] = 0.5, [("Steel", "Electric")] = 0.5,
        [("Steel", "Ice")] = 2, [("Steel", "Rock")] = 2, [("Steel", "Steel")] = 0.5, [("Steel", "Fairy")] = 2,
        [("Fairy", "Fire")] = 0.5, [("Fairy", "Fighting")] = 2, [("Fairy", "Poison")] = 0.5,
        [("Fairy", "Dragon")] = 2, [("Fairy", "Dark")] = 2, [("Fairy", "Steel")] = 0.5
    };

    public static double Multiplier(string atk, string def, int generation)
    {
        if (generation <= 5 && (atk == "Ghost" || atk == "Dark") && def == "Steel")
            return 0.5;
        return Chart.GetValueOrDefault((atk, def), 1.0);
    }

    public static TypeCoverageResult Analyze(IEnumerable<TrackedPokemon> team, int generation)
    {
        var teamList = team.ToList();
        var activeTypes = generation <= 5
            ? AllTypes.Where(t => t != "Fairy").ToArray()
            : AllTypes;

        var defensive = new List<TypeRow>(activeTypes.Length);
        foreach (var atk in activeTypes)
        {
            var row = new TypeRow { Type = atk };
            foreach (var mon in teamList)
            {
                var mult = mon.Types.Distinct().Aggregate(1.0, (acc, def) => acc * Multiplier(atk, def, generation));
                row.Members.Add(new TypeCoverageMember(mon.Id, mult));
                if (mult == 0) row.Immune++;
                else if (mult <= 0.25) row.ResistQuarter++;
                else if (mult < 1) row.ResistHalf++;
                else if (mult >= 4) row.Weak4x++;
                else if (mult >= 2) row.Weak2x++;
                else row.Neutral++;
            }
            row.NetScore = (row.Immune * 2 + row.ResistQuarter * 2 + row.ResistHalf) - (row.Weak4x * 2 + row.Weak2x);
            defensive.Add(row);
        }

        // Offensive STAB coverage against each defending type
        var offensive = activeTypes.Select(def => new OffensiveTypeRow
        {
            Type = def,
            SuperEffectiveCount = teamList.Count(mon => mon.Types.Any(atk => Multiplier(atk, def, generation) >= 2.0))
        }).ToList();

        return new TypeCoverageResult
        {
            Generation = generation,
            Defensive = defensive,
            Offensive = offensive
        };
    }
}

public sealed record MatchupMonRef(string Id, string DisplayName, int Level, int EstimatedSpeed, double Multiplier);

public sealed record BossMonMatchup(
    string Species,
    int SpeciesId,
    int Level,
    string[] Types,
    int EstimatedSpeed,
    List<MatchupMonRef> OffensiveAnswers,
    List<MatchupMonRef> DefensiveChecks,
    List<MatchupMonRef> Threatened,
    List<string> OutspeedsBy
);

public sealed record BossMatchupResult(
    string BossId,
    string BossName,
    int ReadinessScore,
    List<string> Warnings,
    List<BossMonMatchup> Breakdown
);

public static class BossMatchupAnalyzer
{
    public static BossMatchupResult Analyze(BossFight boss, IEnumerable<TrackedPokemon> team, string? gameVersion, int generation)
    {
        var teamList = team.ToList();
        var gv = PokedexService.ResolveVersion(gameVersion);
        var personal = PKHeX.Core.GameData.GetPersonal(gv);
        var speciesNames = PKHeX.Core.GameInfo.Strings.specieslist;

        var nameToId = new Dictionary<string, ushort>(StringComparer.OrdinalIgnoreCase);
        for (ushort i = 1; i < speciesNames.Length; i++)
            nameToId.TryAdd(speciesNames[i], i);

        var teamSpeeds = teamList.ToDictionary(
            p => p.Id,
            p => EstimateTeamSpeed(p, personal)
        );

        var breakdown = new List<BossMonMatchup>();
        var warnings = new List<string>();

        foreach (var bm in boss.Team)
        {
            var spId = nameToId.GetValueOrDefault(bm.Species, (ushort)0);
            var detail = spId > 0 ? PokedexService.GetSpeciesDetail(spId, 0, gameVersion) : null;
            var bossTypes = detail?.Types ?? [];
            var bossBaseSpe = detail?.BaseStats.Spe ?? 70;
            var bossSpe = CalcStat(bossBaseSpe, 24, 0, bm.Level, 1.0);

            var answers = new List<MatchupMonRef>();
            var checks = new List<MatchupMonRef>();
            var threatened = new List<MatchupMonRef>();
            var outspeeds = new List<string>();

            foreach (var mon in teamList)
            {
                var monName = string.IsNullOrWhiteSpace(mon.Nickname) ? mon.SpeciesName : $"{mon.Nickname} ({mon.SpeciesName})";
                var monSpe = teamSpeeds[mon.Id];
                if (monSpe >= bossSpe) outspeeds.Add(monName);

                var bestOff = bossTypes.Length == 0
                    ? 1.0
                    : mon.Types.Select(atk => bossTypes.Aggregate(1.0, (acc, def) => acc * TypeChart.Multiplier(atk, def, generation))).DefaultIfEmpty(1.0).Max();

                if (bestOff >= 2.0)
                    answers.Add(new MatchupMonRef(mon.Id, monName, mon.Level, monSpe, bestOff));

                if (bossTypes.Length > 0)
                {
                    var worstIncoming = bossTypes
                        .Select(atk => mon.Types.Distinct().Aggregate(1.0, (acc, def) => acc * TypeChart.Multiplier(atk, def, generation)))
                        .Max();

                    if (worstIncoming < 1.0)
                        checks.Add(new MatchupMonRef(mon.Id, monName, mon.Level, monSpe, worstIncoming));
                    else if (worstIncoming >= 2.0)
                        threatened.Add(new MatchupMonRef(mon.Id, monName, mon.Level, monSpe, worstIncoming));
                }
            }

            if (answers.Count == 0 && checks.Count == 0)
                warnings.Add($"No super-effective STAB or safe resistance against {bm.Species} (Lv.{bm.Level}).");

            breakdown.Add(new BossMonMatchup(bm.Species, spId, bm.Level, bossTypes, bossSpe, answers, checks, threatened, outspeeds));
        }

        var covered = breakdown.Count(b => b.OffensiveAnswers.Count > 0 || b.DefensiveChecks.Count > 0);
        var score = breakdown.Count == 0 ? 100 : (int)Math.Round(100.0 * covered / breakdown.Count);

        return new BossMatchupResult(boss.Id, boss.Name, score, warnings, breakdown);
    }

    private static int EstimateTeamSpeed(TrackedPokemon p, PKHeX.Core.IPersonalTable personal)
    {
        var baseSpe = p.SpeciesId > 0 && p.SpeciesId <= personal.MaxSpeciesID
            ? personal.GetFormEntry((ushort)p.SpeciesId, p.Form).SPE
            : 70;
        var iv = p.Ivs.Length >= 6 ? p.Ivs[5] : 15;
        var ev = p.Evs.Length >= 6 ? p.Evs[5] : 0;
        var mult = p.Nature.ToLowerInvariant() switch
        {
            "timid" or "jolly" or "hasty" or "naive" => 1.1,
            "brave" or "relaxed" or "quiet" or "sassy" => 0.9,
            _ => 1.0
        };
        return CalcStat(baseSpe, iv, ev, p.Level, mult);
    }

    private static int CalcStat(int baseStat, int iv, int ev, int level, double natureMult) =>
        (int)Math.Floor(((2 * baseStat + iv + ev / 4) * level / 100.0 + 5) * natureMult);
}

public sealed record DamageMoveOption(string Name, string? Type, string? Category, int? Power);

public sealed record DamageCalcRequest(
    string PokemonId,
    string BossId,
    int BossMonIndex,
    bool PlayerAttacking,
    string MoveName,
    int BasePower,
    string Category,
    string? MoveType,
    int AtkStage = 0,
    int DefStage = 0,
    bool IsCrit = false
);

public sealed record DamageCalcResult(
    int MinDamage,
    int MaxDamage,
    int DefenderMaxHp,
    double MinPercent,
    double MaxPercent,
    double TypeEffectiveness,
    bool IsStab,
    string ResolvedMoveType,
    string KoText
);

public static class DamageCalculator
{
    private static readonly string[] TypeNames =
    [
        "Normal", "Fighting", "Flying", "Poison", "Ground", "Rock", "Bug", "Ghost", "Steel",
        "Fire", "Water", "Grass", "Electric", "Psychic", "Ice", "Dragon", "Dark", "Fairy"
    ];

    public static DamageCalcResult Calculate(Run run, BossFight boss, DamageCalcRequest req)
    {
        var playerMon = run.Pokemon.FirstOrDefault(p => p.Id == req.PokemonId)
            ?? throw new InvalidOperationException("Selected Pokémon not found.");
        if (req.BossMonIndex < 0 || req.BossMonIndex >= boss.Team.Count)
            throw new InvalidOperationException("Boss Pokémon index out of range.");

        var bossMon = boss.Team[req.BossMonIndex];
        var gv = PokedexService.ResolveVersion(run.GameVersion);
        var personal = PKHeX.Core.GameData.GetPersonal(gv);
        var strings = PKHeX.Core.GameInfo.Strings;

        // Resolve boss species ID & stats
        ushort bossSpId = 0;
        for (ushort i = 1; i < strings.specieslist.Length; i++)
        {
            if (string.Equals(strings.specieslist[i], bossMon.Species, StringComparison.OrdinalIgnoreCase))
            {
                bossSpId = i;
                break;
            }
        }
        var bossDetail = bossSpId > 0 ? PokedexService.GetSpeciesDetail(bossSpId, 0, run.GameVersion) : null;
        var bossTypes = bossDetail?.Types ?? [];
        var bossBase = bossDetail?.BaseStats ?? new BaseStats(75, 75, 75, 75, 75, 75, 450);

        var pEntry = playerMon.SpeciesId > 0 && playerMon.SpeciesId <= personal.MaxSpeciesID
            ? personal.GetFormEntry((ushort)playerMon.SpeciesId, playerMon.Form)
            : null;
        var pBase = pEntry is not null
            ? new BaseStats(pEntry.HP, pEntry.ATK, pEntry.DEF, pEntry.SPA, pEntry.SPD, pEntry.SPE, pEntry.GetBaseStatTotal())
            : new BaseStats(75, 75, 75, 75, 75, 75, 450);

        var pHp = playerMon.MaxHp > 0 ? playerMon.MaxHp : CalcHp(pBase.Hp, GetIv(playerMon, 0), GetEv(playerMon, 0), playerMon.Level);
        var bHp = CalcHp(bossBase.Hp, 24, 0, bossMon.Level);

        var isPhysical = !string.Equals(req.Category, "Special", StringComparison.OrdinalIgnoreCase);
        var (atkStat, atkLv, atkTypes) = req.PlayerAttacking
            ? (CalcStat(isPhysical ? pBase.Atk : pBase.SpA, GetIv(playerMon, isPhysical ? 1 : 3), GetEv(playerMon, isPhysical ? 1 : 3), playerMon.Level, NatureMult(playerMon.Nature, isPhysical ? "Atk" : "SpA")), playerMon.Level, playerMon.Types)
            : (CalcStat(isPhysical ? bossBase.Atk : bossBase.SpA, 24, 0, bossMon.Level, 1.0), bossMon.Level, bossTypes);

        var (defStat, defHp, defTypes) = req.PlayerAttacking
            ? (CalcStat(isPhysical ? bossBase.Def : bossBase.SpD, 24, 0, bossMon.Level, 1.0), bHp, bossTypes)
            : (CalcStat(isPhysical ? pBase.Def : pBase.SpD, GetIv(playerMon, isPhysical ? 2 : 4), GetEv(playerMon, isPhysical ? 2 : 4), playerMon.Level, NatureMult(playerMon.Nature, isPhysical ? "Def" : "SpD")), pHp, playerMon.Types);

        var moveType = ResolveMoveType(req.MoveType, req.MoveName, strings.movelist, gv.GetContextFromSaved());
        var stab = atkTypes.Any(t => string.Equals(t, moveType, StringComparison.OrdinalIgnoreCase)) ? 1.5 : 1.0;
        var eff = defTypes.Length == 0
            ? 1.0
            : defTypes.Distinct().Aggregate(1.0, (acc, d) => acc * TypeChart.Multiplier(moveType, d, run.Generation));

        var effAtk = ApplyStage(atkStat, req.IsCrit && req.AtkStage < 0 ? 0 : req.AtkStage);
        var effDef = Math.Max(1, ApplyStage(defStat, req.IsCrit && req.DefStage > 0 ? 0 : req.DefStage));
        var critMult = req.IsCrit ? (run.Generation >= 6 ? 1.5 : 2.0) : 1.0;

        var baseDmg = Math.Floor(Math.Floor(Math.Floor(2.0 * atkLv / 5 + 2) * Math.Max(1, req.BasePower) * effAtk / effDef) / 50.0) + 2;
        var minDmg = eff == 0 ? 0 : Math.Max(1, (int)Math.Floor(baseDmg * 0.85 * stab * eff * critMult));
        var maxDmg = eff == 0 ? 0 : Math.Max(1, (int)Math.Floor(baseDmg * 1.00 * stab * eff * critMult));

        var minPct = Math.Round(100.0 * minDmg / Math.Max(1, defHp), 1);
        var maxPct = Math.Round(100.0 * maxDmg / Math.Max(1, defHp), 1);

        var koText = eff == 0 ? "Immune (0×)"
            : minDmg >= defHp ? "Guaranteed OHKO"
            : maxDmg >= defHp ? "Possible OHKO"
            : minDmg * 2 >= defHp ? "Guaranteed 2HKO"
            : maxDmg * 2 >= defHp ? "Possible 2HKO"
            : minDmg * 3 >= defHp ? "Guaranteed 3HKO"
            : $"{Math.Ceiling((double)defHp / Math.Max(1, maxDmg))}–{Math.Ceiling((double)defHp / Math.Max(1, minDmg))}HKO";

        return new DamageCalcResult(minDmg, maxDmg, defHp, minPct, maxPct, eff, stab > 1.0, moveType, koText);
    }

    private static string ResolveMoveType(string? explicitType, string moveName, string[] movelist, PKHeX.Core.EntityContext ctx)
    {
        if (!string.IsNullOrWhiteSpace(explicitType))
            return TypeNames.FirstOrDefault(type => type.Equals(explicitType, StringComparison.OrdinalIgnoreCase)) ?? explicitType;
        for (ushort i = 1; i < movelist.Length; i++)
        {
            if (string.Equals(movelist[i], moveName, StringComparison.OrdinalIgnoreCase))
            {
                var tid = PKHeX.Core.MoveInfo.GetType(i, ctx);
                return tid < TypeNames.Length ? TypeNames[tid] : "Normal";
            }
        }
        return "Normal";
    }

    private static int GetIv(TrackedPokemon p, int idx) => p.Ivs.Length > idx ? p.Ivs[idx] : 15;
    private static int GetEv(TrackedPokemon p, int idx) => p.Evs.Length > idx ? p.Evs[idx] : 0;

    private static int ApplyStage(int stat, int stage)
    {
        var s = Math.Clamp(stage, -6, 6);
        return s >= 0 ? (int)Math.Floor(stat * (2 + s) / 2.0) : (int)Math.Floor(stat * 2.0 / (2 - s));
    }

    private static int CalcHp(int baseHp, int iv, int ev, int level) =>
        baseHp == 1 ? 1 : (int)Math.Floor((2 * baseHp + iv + ev / 4) * level / 100.0) + level + 10;

    private static int CalcStat(int baseStat, int iv, int ev, int level, double mult) =>
        (int)Math.Floor(((2 * baseStat + iv + ev / 4) * level / 100.0 + 5) * mult);

    private static double NatureMult(string nature, string stat)
    {
        var n = nature.ToLowerInvariant();
        return stat switch
        {
            "Atk" => n is "lonely" or "adamant" or "naughty" or "brave" ? 1.1 : n is "bold" or "modest" or "calm" or "timid" ? 0.9 : 1.0,
            "Def" => n is "bold" or "impish" or "lax" or "relaxed" ? 1.1 : n is "lonely" or "mild" or "gentle" or "hasty" ? 0.9 : 1.0,
            "SpA" => n is "modest" or "mild" or "rash" or "quiet" ? 1.1 : n is "adamant" or "impish" or "careful" or "jolly" ? 0.9 : 1.0,
            "SpD" => n is "calm" or "gentle" or "careful" or "sassy" ? 1.1 : n is "naughty" or "lax" or "rash" or "naive" ? 0.9 : 1.0,
            _ => 1.0
        };
    }
}
