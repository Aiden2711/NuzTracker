using System.Collections.Concurrent;
using System.Reflection;
using PKHeX.Core;

namespace NuzTracker.Api;

public sealed record WildEncounterSlot(
    int SpeciesId,
    string SpeciesName,
    string Method,
    int MinLevel,
    int MaxLevel,
    string EvolutionLineKey
);

public sealed record RouteEncounterTable(
    int LocationId,
    string LocationName,
    List<WildEncounterSlot> Slots
);

// shortcut: reflection over PKHeX.Core internal Encounters* static fields; update field map if PKHeX.Core renames them.
public static class EncounterTableService
{
    private static readonly ConcurrentDictionary<GameVersion, List<(ushort Location, ushort Species, byte Form, byte Min, byte Max, string Method)>> Cache = new();

    public static RouteEncounterTable GetRouteEncounters(string? version, int locationId)
    {
        var gv = PokedexService.ResolveVersion(version);
        var locName = GameInfo.GetLocationName(false, (ushort)locationId, gv.Generation, gv.Generation, gv);
        if (string.IsNullOrWhiteSpace(locName)) locName = $"Location #{locationId}";

        var raw = Cache.GetOrAdd(gv, LoadAreasForVersion);
        var strings = GameInfo.Strings.specieslist;
        var evoTree = EvolutionTree.GetEvolutionTree(gv.GetContextFromSaved());

        var merged = new Dictionary<(ushort Species, string Method), WildEncounterSlot>();
        foreach (var entry in raw)
        {
            if (entry.Location != locationId || entry.Species == 0 || entry.Species >= strings.Length) continue;
            var key = (entry.Species, entry.Method);
            if (merged.TryGetValue(key, out var existing))
            {
                merged[key] = existing with
                {
                    MinLevel = Math.Min(existing.MinLevel, entry.Min),
                    MaxLevel = Math.Max(existing.MaxLevel, entry.Max)
                };
            }
            else
            {
                var baseSpecies = PokedexService.ResolveBaseSpecies(evoTree, entry.Species, entry.Form);
                merged[key] = new WildEncounterSlot(
                    entry.Species,
                    strings[entry.Species],
                    entry.Method,
                    entry.Min,
                    entry.Max,
                    $"line:{baseSpecies}"
                );
            }
        }

        var slots = merged.Values
            .OrderBy(s => s.Method)
            .ThenBy(s => s.MinLevel)
            .ThenBy(s => s.SpeciesName)
            .ToList();

        return new RouteEncounterTable(locationId, locName, slots);
    }

    private static List<(ushort Location, ushort Species, byte Form, byte Min, byte Max, string Method)> LoadAreasForVersion(GameVersion gv)
    {
        var list = new List<(ushort, ushort, byte, byte, byte, string)>();
        var asm = typeof(PKM).Assembly;

        var (typeName, fieldHints) = gv switch
        {
            GameVersion.R => ("PKHeX.Core.Encounters3RSE", new[] { "SlotsR" }),
            GameVersion.S => ("PKHeX.Core.Encounters3RSE", new[] { "SlotsS" }),
            GameVersion.E => ("PKHeX.Core.Encounters3RSE", new[] { "SlotsE" }),
            GameVersion.FR => ("PKHeX.Core.Encounters3FRLG", new[] { "SlotsFR" }),
            GameVersion.LG => ("PKHeX.Core.Encounters3FRLG", new[] { "SlotsLG" }),
            GameVersion.D => ("PKHeX.Core.Encounters4DPPt", new[] { "SlotsD" }),
            GameVersion.P => ("PKHeX.Core.Encounters4DPPt", new[] { "SlotsP" }),
            GameVersion.Pt => ("PKHeX.Core.Encounters4DPPt", new[] { "SlotsPt" }),
            GameVersion.HG => ("PKHeX.Core.Encounters4HGSS", new[] { "SlotsHG" }),
            GameVersion.SS => ("PKHeX.Core.Encounters4HGSS", new[] { "SlotsSS" }),
            GameVersion.B => ("PKHeX.Core.Encounters5BW", new[] { "SlotsB" }),
            GameVersion.W => ("PKHeX.Core.Encounters5BW", new[] { "SlotsW" }),
            GameVersion.B2 => ("PKHeX.Core.Encounters5B2W2", new[] { "SlotsB2" }),
            GameVersion.W2 => ("PKHeX.Core.Encounters5B2W2", new[] { "SlotsW2" }),
            GameVersion.X => ("PKHeX.Core.Encounters6XY", new[] { "SlotsX" }),
            GameVersion.Y => ("PKHeX.Core.Encounters6XY", new[] { "SlotsY" }),
            GameVersion.OR => ("PKHeX.Core.Encounters6AO", new[] { "SlotsOR", "SlotsA" }),
            GameVersion.AS => ("PKHeX.Core.Encounters6AO", new[] { "SlotsAS", "SlotsO" }),
            GameVersion.SN => ("PKHeX.Core.Encounters7SM", new[] { "SlotsSN" }),
            GameVersion.MN => ("PKHeX.Core.Encounters7SM", new[] { "SlotsMN" }),
            GameVersion.US => ("PKHeX.Core.Encounters7USUM", new[] { "SlotsUS" }),
            GameVersion.UM => ("PKHeX.Core.Encounters7USUM", new[] { "SlotsUM" }),
            GameVersion.SW => ("PKHeX.Core.Encounters8", new[] { "SlotsSW" }),
            GameVersion.SH => ("PKHeX.Core.Encounters8", new[] { "SlotsSH" }),
            GameVersion.BD => ("PKHeX.Core.Encounters8b", new[] { "SlotsBD" }),
            GameVersion.SP => ("PKHeX.Core.Encounters8b", new[] { "SlotsSP" }),
            GameVersion.SL => ("PKHeX.Core.Encounters9", new[] { "SlotsSL", "SlotsS" }),
            GameVersion.VL => ("PKHeX.Core.Encounters9", new[] { "SlotsVL", "SlotsV" }),
            _ => ("", Array.Empty<string>())
        };

        if (string.IsNullOrEmpty(typeName)) return list;
        var type = asm.GetType(typeName);
        if (type is null) return list;

        const BindingFlags flags = BindingFlags.Static | BindingFlags.Public | BindingFlags.NonPublic;
        foreach (var fieldName in fieldHints)
        {
            var field = type.GetField(fieldName, flags);
            if (field?.GetValue(null) is not Array areas) continue;

            foreach (var area in areas)
            {
                if (area is null) continue;
                var areaType = area.GetType();
                var method = areaType.GetProperty("Type")?.GetValue(area)?.ToString() ?? "Wild";
                if (areaType.GetProperty("Slots")?.GetValue(area) is not Array slots) continue;

                foreach (var slot in slots)
                {
                    if (slot is null) continue;
                    var st = slot.GetType();
                    var loc = Convert.ToUInt16(st.GetProperty("Location")?.GetValue(slot) ?? 0);
                    var sp = Convert.ToUInt16(st.GetProperty("Species")?.GetValue(slot) ?? 0);
                    var form = Convert.ToByte(st.GetProperty("Form")?.GetValue(slot) ?? 0);
                    var min = Convert.ToByte(st.GetProperty("LevelMin")?.GetValue(slot) ?? 1);
                    var max = Convert.ToByte(st.GetProperty("LevelMax")?.GetValue(slot) ?? min);
                    if (loc > 0 && sp > 0)
                        list.Add((loc, sp, form, min, max, method));
                }
            }
            if (list.Count > 0) break;
        }
        return list;
    }
}
