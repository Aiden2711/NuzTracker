using System.Collections.Concurrent;
using System.Text.Json;
using System.Text.Json.Serialization;
using System.Text.RegularExpressions;

namespace NuzTracker.Api;

public sealed partial class LockstepDataService
{
    public const string DefaultPackId = "firered";
    public const string CustomPackPrefix = "custom-";

    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web)
    {
        PropertyNameCaseInsensitive = true
    };

    private static readonly string[] ValidLanguages = ["de", "en", "fr", "es", "it"];
    private static readonly string[] ValidSpriteSets =
        ["red-blue", "crystal", "emerald", "firered-leafgreen", "platinum", "heartgold-soulsilver", "black-white", "modern"];
    private static readonly string[] ValidPackKinds = ["official", "romhack", "fangame"];
    private static readonly string[] ValidMethods =
        ["walk", "old-rod", "good-rod", "super-rod", "surf", "rock-smash", "headbutt", "sweet-scent", "gift", "static", "trade", "fossil", "swarm", "radar", "poke-radar", "radio", "underwater", "dive", "special", "berry-trees", "sos", "overworld", "raid", "other"];

    public string LockstepDataDir { get; }
    public string CustomGamesDir { get; }

    private readonly ConcurrentDictionary<string, object?> _cache = new();

    public LockstepDataService(string? lockstepDataDir = null, string? customGamesDir = null)
    {
        LockstepDataDir = lockstepDataDir ?? LocateLockstepDataDir() ?? "";
        CustomGamesDir = customGamesDir ?? LocateCustomGamesDir();
    }

    public bool IsAvailable => !string.IsNullOrEmpty(LockstepDataDir) && Directory.Exists(LockstepDataDir);

    private static string? LocateLockstepDataDir()
    {
        var env = Environment.GetEnvironmentVariable("NUZTRACKER_DATA_DIR");
        if (!string.IsNullOrWhiteSpace(env))
        {
            var fromEnv = Path.Combine(env, "lockstep");
            if (Directory.Exists(fromEnv)) return fromEnv;
            if (Directory.Exists(env) && File.Exists(Path.Combine(env, "pokemon.json"))) return env;
        }

        var current = new DirectoryInfo(AppContext.BaseDirectory);
        for (var i = 0; i < 8 && current is not null; i++)
        {
            var candidate = Path.Combine(current.FullName, "data", "lockstep");
            if (Directory.Exists(candidate)) return candidate;
            current = current.Parent;
        }
        var cwd = Path.Combine(Directory.GetCurrentDirectory(), "data", "lockstep");
        return Directory.Exists(cwd) ? cwd : null;
    }

    private static string LocateCustomGamesDir()
    {
        var env = Environment.GetEnvironmentVariable("NUZTRACKER_CUSTOM_GAMES_DIR");
        if (!string.IsNullOrWhiteSpace(env)) return Path.GetFullPath(env);

        var current = new DirectoryInfo(AppContext.BaseDirectory);
        for (var i = 0; i < 8 && current is not null; i++)
        {
            if (Directory.Exists(Path.Combine(current.FullName, "data")))
                return Path.Combine(current.FullName, "data", "custom-games");
            current = current.Parent;
        }
        return Path.Combine(Directory.GetCurrentDirectory(), "data", "custom-games");
    }

    public static bool IsValidPackId(string? id) =>
        !string.IsNullOrWhiteSpace(id) && PackIdRegex().IsMatch(id);

    [GeneratedRegex("^[a-z0-9-]+$")]
    private static partial Regex PackIdRegex();

    [GeneratedRegex("^[a-z0-9]+(--?[a-z0-9]+)*$")]
    private static partial Regex SlugRegex();

    private T ReadGlobalJson<T>(string relativePath, T fallback)
    {
        if (!IsAvailable) return fallback;
        var fullPath = Path.Combine(LockstepDataDir, relativePath);
        return (T)(_cache.GetOrAdd($"g:{fullPath}", _ =>
        {
            if (!File.Exists(fullPath)) return fallback!;
            return JsonSerializer.Deserialize<T>(File.ReadAllText(fullPath), JsonOptions) ?? fallback!;
        }) ?? fallback!);
    }

    private string? ResolvePackDir(string packId)
    {
        if (!IsValidPackId(packId)) return null;
        if (packId.StartsWith(CustomPackPrefix, StringComparison.Ordinal))
        {
            var custom = Path.Combine(CustomGamesDir, packId);
            return Directory.Exists(custom) ? custom : null;
        }
        if (!IsAvailable) return null;
        var builtIn = Path.Combine(LockstepDataDir, "games", packId);
        return Directory.Exists(builtIn) ? builtIn : null;
    }

    private T? ReadPackFile<T>(string packId, string filename) where T : class
    {
        var dir = ResolvePackDir(packId);
        if (dir is null) return null;
        var full = Path.Combine(dir, filename);
        if (!File.Exists(full)) return null;
        if (packId.StartsWith(CustomPackPrefix, StringComparison.Ordinal))
            return JsonSerializer.Deserialize<T>(File.ReadAllText(full), JsonOptions);

        return _cache.GetOrAdd($"p:{full}", _ =>
            JsonSerializer.Deserialize<T>(File.ReadAllText(full), JsonOptions)) as T;
    }

    public string ResolvePackId(string? gameVersion, string? preferredPackId = null)
    {
        if (!string.IsNullOrWhiteSpace(preferredPackId) && ResolvePackDir(preferredPackId) is not null)
            return preferredPackId;

        var v = (gameVersion ?? "").Trim().ToUpperInvariant();
        return v switch
        {
            "RD" or "BU" or "GN" or "RB" or "RBY" => "red-blue",
            "YW" => "yellow",
            "GD" or "SI" or "GS" => "gold-silver",
            "C" or "GSC" => "crystal",
            "R" => "ruby",
            "S" => "sapphire",
            "E" or "RSE" => "emerald",
            "FR" or "LG" or "FRLG" => "firered",
            "D" or "P" or "DP" => "diamond-pearl",
            "PT" or "DPPT" => "platinum",
            "HG" => "heartgold",
            "SS" or "HGSS" => "soulsilver",
            "B" or "BW" => "black",
            "W" => "white",
            "B2" or "W2" or "B2W2" => "black-2-white-2",
            "X" or "Y" or "XY" => "x-y",
            "OR" or "ORAS" => "omega-ruby",
            "AS" => "alpha-sapphire",
            "SN" or "SM" => "sun",
            "MN" => "moon",
            "US" or "USUM" => "ultra-sun",
            "UM" => "ultra-moon",
            "SW" or "SWSH" => "sword",
            "SH" => "shield",
            "BD" or "SP" or "BDSP" => "brilliant-diamond-shining-pearl",
            "SL" or "VL" or "SV" => "scarlet-violet",
            _ => DefaultPackId
        };
    }

    public static string InferGameVersionFromPack(LsGameInfo game) => game.Id switch
    {
        "red-blue" => "RD",
        "yellow" => "YW",
        "gold-silver" => "GD",
        "crystal" => "C",
        "ruby" or "sinking-sapphire" or "rising-ruby" => game.Id == "sinking-sapphire" ? "AS" : game.Id == "rising-ruby" ? "OR" : "R",
        "sapphire" => "S",
        "emerald" or "emerald-kaizo" or "blazing-emerald" or "blazing-emerald-v1-6" or "inclement-emerald" or "run-and-bun" or "glazed" or "blazed-glazed" => "E",
        "firered" or "radical-red" or "unbound" => "FR",
        "diamond-pearl" => "D",
        "platinum" or "renegade-platinum" or "platinum-kaizo" => "Pt",
        "heartgold" or "sacred-gold" => "HG",
        "soulsilver" or "storm-silver" => "SS",
        "black" or "blaze-black" => "B",
        "white" or "volt-white" => "W",
        "black-2-white-2" or "blaze-black-2-volt-white-2-redux" or "blaze-black-2-volt-white-2-redux-v1-4-1" => "B2",
        "x-y" or "new-generations" => "X",
        "omega-ruby" => "OR",
        "alpha-sapphire" => "AS",
        "sun" => "SN",
        "moon" => "MN",
        "ultra-sun" => "US",
        "ultra-moon" => "UM",
        "sword" => "SW",
        "shield" => "SH",
        "brilliant-diamond-shining-pearl" => "BD",
        "scarlet-violet" => "SL",
        "infinite-fusion-classic" or "infinite-fusion-remix" => "B2",
        _ => game.Generation switch
        {
            1 => "RD",
            2 => "C",
            3 => "E",
            4 => "Pt",
            5 => "B2",
            6 => "X",
            7 => "US",
            8 => "SW",
            9 => "SL",
            _ => "E"
        }
    };

    public List<LsGamePackSummary> ListPacks()
    {
        var dirs = new List<(string Dir, bool IsCustom)>();
        if (IsAvailable)
        {
            var gamesRoot = Path.Combine(LockstepDataDir, "games");
            if (Directory.Exists(gamesRoot))
                dirs.AddRange(Directory.EnumerateDirectories(gamesRoot).Select(d => (d, false)));
        }
        if (Directory.Exists(CustomGamesDir))
        {
            dirs.AddRange(Directory.EnumerateDirectories(CustomGamesDir)
                .Where(d => Path.GetFileName(d).StartsWith(CustomPackPrefix, StringComparison.Ordinal))
                .Select(d => (d, true)));
        }

        var list = new List<LsGamePackSummary>();
        foreach (var (dir, isCustom) in dirs)
        {
            var gamePath = Path.Combine(dir, "game.json");
            if (!File.Exists(gamePath)) continue;
            try
            {
                var game = JsonSerializer.Deserialize<LsGameInfo>(File.ReadAllText(gamePath), JsonOptions);
                if (game is null || string.IsNullOrWhiteSpace(game.Id)) continue;
                var overrides = File.Exists(Path.Combine(dir, "evolution-overrides.json"))
                    ? JsonSerializer.Deserialize<List<LsEvolutionOverride>>(File.ReadAllText(Path.Combine(dir, "evolution-overrides.json")), JsonOptions) ?? []
                    : [];
                var overrideCats = overrides
                    .Select(o => string.IsNullOrWhiteSpace(o.Category) ? "impossible" : o.Category)
                    .Where(c => c != "game")
                    .Distinct(StringComparer.OrdinalIgnoreCase)
                    .ToList();

                list.Add(new LsGamePackSummary
                {
                    Id = game.Id,
                    Sort = game.Sort,
                    Kind = isCustom ? "custom" : (game.Kind ?? "official"),
                    Generation = game.Generation,
                    DataGeneration = game.DataGeneration ?? game.Generation,
                    DexLimit = game.DexLimit,
                    SpriteSet = game.SpriteSet,
                    VersionGroup = game.VersionGroup,
                    TrainerSet = game.TrainerSet,
                    CatchEngine = game.CatchEngine,
                    MissingBalls = game.MissingBalls ?? [],
                    RegionalForms = game.RegionalForms,
                    SpeciesAllowlist = game.Species,
                    NameLang = game.NameLang,
                    SpeciesData = game.SpeciesData,
                    FakemonPack = game.FakemonPack,
                    Fusion = game.Fusion,
                    Names = game.Names,
                    GameVersion = InferGameVersionFromPack(game),
                    EvolutionOverrideCategories = overrideCats,
                    HasEncounters = File.Exists(Path.Combine(dir, "encounters.json")),
                    HasTrainers = File.Exists(Path.Combine(dir, "trainers.json")),
                    HasLocations = File.Exists(Path.Combine(dir, "locations.json")),
                    IsCustom = isCustom
                });
            }
            catch
            {
                // Skip malformed custom packs rather than breaking the picker
            }
        }
        return list.OrderBy(p => p.Sort).ThenBy(p => p.Id, StringComparer.Ordinal).ToList();
    }

    public LsGameInfo? GetGameInfo(string packId) => ReadPackFile<LsGameInfo>(packId, "game.json");

    public List<LsRoute> GetRoutes(string packId) =>
        ReadPackFile<List<LsRoute>>(packId, "routes.json") ?? [];

    public List<LsLevelCap> GetLevelCaps(string packId) =>
        ReadPackFile<List<LsLevelCap>>(packId, "levelcaps.json") ?? [];

    public Dictionary<string, int[]> GetLocationsMap(string packId)
    {
        var file = ReadPackFile<LsLocationsFile>(packId, "locations.json");
        return file?.Locations ?? [];
    }

    public Dictionary<string, List<LsEncounterSlot>> GetEncounters(string packId) =>
        ReadPackFile<Dictionary<string, List<LsEncounterSlot>>>(packId, "encounters.json") ?? [];

    public Dictionary<string, List<LsTrainer>> GetTrainers(string packId) =>
        ReadPackFile<Dictionary<string, List<LsTrainer>>>(packId, "trainers.json") ?? [];

    public List<LsEvolutionOverride> GetEvolutionOverrides(string packId) =>
        ReadPackFile<List<LsEvolutionOverride>>(packId, "evolution-overrides.json") ?? [];

    public Dictionary<string, int> GetGen3InternalToNational()
    {
        var raw = ReadGlobalJson("sync/gen3-species.json", new LsGen3SpeciesFile());
        return raw.InternalToNational ?? [];
    }

    public List<LsPokemon> GetAllRawPokemon() =>
        ReadGlobalJson("pokemon.json", new List<LsPokemon>());

    public List<LsFakemon> GetAllFakemon() =>
        ReadGlobalJson<LsFakemonFile>("fakemon.json", new LsFakemonFile()).Fakemon ?? [];

    public List<LsPokemon> GetPokemonForPack(string packId)
    {
        var game = GetGameInfo(packId);
        if (game is null) return [];
        var dataGen = game.DataGeneration ?? game.Generation;
        var history = ReadGlobalJson("pokemon-history.json", new List<LsPokemonHistoryEntry>());
        var raw = GetAllRawPokemon();
        var fakemon = GetAllFakemon().Where(f => f.Pack == (game.FakemonPack ?? game.Id)).ToList();

        HashSet<int>? allowlist = null;
        if (game.Species)
        {
            var entries = ReadPackFile<List<LsSpeciesAllowEntry>>(packId, "species.json") ?? [];
            allowlist = entries.Select(e => e.OurId).ToHashSet();
        }

        var speciesDataMap = new Dictionary<int, LsSpeciesDataEntry>();
        if (!string.IsNullOrWhiteSpace(game.SpeciesData))
        {
            var sFile = ReadGlobalJson<LsSpeciesDataFile>(Path.Combine("shared", $"{game.SpeciesData}-species.json"), new LsSpeciesDataFile());
            foreach (var entry in sFile.Species ?? [])
                speciesDataMap[entry.Id] = entry;
        }

        var result = new List<LsPokemon>();
        foreach (var mon in raw)
        {
            var isForm = mon.BaseId is not null;
            if (!isForm)
            {
                if (allowlist is not null)
                {
                    if (!allowlist.Contains(mon.Id)) continue;
                }
                else if (mon.Id > game.DexLimit)
                {
                    continue;
                }
            }
            else
            {
                if (mon.Since is int since && since > dataGen) continue;
                if (game.Fusion is not null && mon.Since is not null) continue;
                var baseAllowed = allowlist is not null
                    ? (allowlist.Contains(mon.BaseId!.Value) || allowlist.Contains(mon.Id))
                    : mon.BaseId!.Value <= game.DexLimit;
                if (!baseAllowed) continue;
            }

            var adjusted = ApplyPokemonHistory(mon, history, dataGen);
            if (speciesDataMap.TryGetValue(adjusted.Id, out var overrideEntry))
            {
                adjusted = adjusted with
                {
                    Types = overrideEntry.Types,
                    Stats = overrideEntry.Stats,
                    Weight = overrideEntry.Weight
                };
            }
            if (!string.IsNullOrWhiteSpace(game.NameLang))
                adjusted = ForceNameLang(adjusted, game.NameLang);

            result.Add(adjusted);
        }

        foreach (var fake in fakemon)
        {
            var p = new LsPokemon
            {
                Id = fake.Id,
                Names = fake.Names,
                Types = fake.Types,
                FamilyId = fake.FamilyId,
                Stats = fake.Stats,
                Legendary = fake.Legendary,
                BaseId = fake.BaseId,
                FormNames = fake.FormNames
            };
            if (!string.IsNullOrWhiteSpace(game.NameLang))
                p = ForceNameLang(p, game.NameLang);
            result.Add(p);
        }

        return result;
    }

    public LsPokemon? GetPokemonByIdForPack(string packId, int id)
    {
        var game = GetGameInfo(packId);
        var dataGen = game is null ? 9 : (game.DataGeneration ?? game.Generation);
        var history = ReadGlobalJson("pokemon-history.json", new List<LsPokemonHistoryEntry>());
        var hit = GetAllRawPokemon().FirstOrDefault(p => p.Id == id);
        if (hit is not null)
        {
            var adjusted = ApplyPokemonHistory(hit, history, dataGen);
            if (game is not null && !string.IsNullOrWhiteSpace(game.SpeciesData))
            {
                var sFile = ReadGlobalJson<LsSpeciesDataFile>(Path.Combine("shared", $"{game.SpeciesData}-species.json"), new LsSpeciesDataFile());
                var overrideEntry = (sFile.Species ?? []).FirstOrDefault(s => s.Id == id);
                if (overrideEntry is not null)
                    adjusted = adjusted with { Types = overrideEntry.Types, Stats = overrideEntry.Stats, Weight = overrideEntry.Weight };
            }
            if (game is not null && !string.IsNullOrWhiteSpace(game.NameLang))
                adjusted = ForceNameLang(adjusted, game.NameLang);
            return adjusted;
        }

        var fake = GetAllFakemon().FirstOrDefault(f => f.Id == id);
        if (fake is null) return null;
        var fp = new LsPokemon
        {
            Id = fake.Id,
            Names = fake.Names,
            Types = fake.Types,
            FamilyId = fake.FamilyId,
            Stats = fake.Stats,
            Legendary = fake.Legendary,
            BaseId = fake.BaseId,
            FormNames = fake.FormNames
        };
        return game is not null && !string.IsNullOrWhiteSpace(game.NameLang) ? ForceNameLang(fp, game.NameLang) : fp;
    }

    private static LsPokemon ForceNameLang(LsPokemon mon, string lang)
    {
        var val = mon.Names.GetValueOrDefault(lang) ?? mon.Names.GetValueOrDefault("en") ?? mon.Names.GetValueOrDefault("de") ?? $"#{mon.Id}";
        var forced = ValidLanguages.ToDictionary(l => l, _ => val);
        Dictionary<string, string>? forcedForms = null;
        if (mon.FormNames is not null)
        {
            var fv = mon.FormNames.GetValueOrDefault(lang) ?? mon.FormNames.GetValueOrDefault("en") ?? "";
            forcedForms = ValidLanguages.ToDictionary(l => l, _ => fv);
        }
        return mon with { Names = forced, FormNames = forcedForms };
    }

    private static LsPokemon ApplyPokemonHistory(LsPokemon mon, List<LsPokemonHistoryEntry> history, int dataGen)
    {
        var applicable = history
            .Where(h => h.Id == mon.Id && dataGen <= h.MaxGeneration)
            .OrderByDescending(h => h.MaxGeneration)
            .ToList();
        if (applicable.Count == 0) return mon;

        var types = mon.Types;
        var stats = mon.Stats;
        foreach (var entry in applicable)
        {
            if (entry.Types is { Count: > 0 })
                types = entry.Types;
            if (entry.Stats is { Count: > 0 })
            {
                var kp = entry.Stats.TryGetValue("hp", out var hp) ? hp : stats.Kp;
                var ang = entry.Stats.TryGetValue("attack", out var atk) ? atk : stats.Ang;
                var vert = entry.Stats.TryGetValue("defense", out var def) ? def : stats.Vert;
                var spa = entry.Stats.TryGetValue("special-attack", out var sAtk) ? sAtk : stats.SpA;
                var spd = entry.Stats.TryGetValue("special-defense", out var sDef) ? sDef : stats.SpD;
                var init = entry.Stats.TryGetValue("speed", out var spe) ? spe : stats.Init;
                int? spezial = stats.Spezial;
                if (entry.Stats.TryGetValue("special", out var gen1Spec))
                {
                    spezial = gen1Spec;
                    spa = gen1Spec;
                    spd = gen1Spec;
                }
                var summe = kp + ang + vert + init + (spezial ?? (spa + spd));
                stats = new LsPokemonStats
                {
                    Kp = kp,
                    Ang = ang,
                    Vert = vert,
                    SpA = spa,
                    SpD = spd,
                    Init = init,
                    Summe = summe,
                    Spezial = spezial
                };
            }
        }
        return mon with { Types = types, Stats = stats };
    }

    public List<LsEvolutionEntry> GetEvolutionsForPack(string packId, Ruleset? ruleset = null)
    {
        var raw = ReadGlobalJson("evolutions.json", new List<LsEvolutionEntry>());
        var formEdges = ReadGlobalJson("form-evolutions.json", new LsFormEvolutionFile()).Edges ?? [];
        var fakemon = GetAllFakemon();

        var byId = raw.ToDictionary(
            e => e.Id,
            e => new LsEvolutionEntry
            {
                Id = e.Id,
                EvolvesFrom = e.EvolvesFrom,
                EvolvesTo = [.. e.EvolvesTo],
                Method = e.Method
            });

        LsEvolutionEntry Ensure(int id)
        {
            if (!byId.TryGetValue(id, out var e))
            {
                e = new LsEvolutionEntry { Id = id, EvolvesFrom = null, EvolvesTo = [] };
                byId[id] = e;
            }
            return e;
        }

        foreach (var edge in formEdges)
        {
            var target = Ensure(edge.To);
            if (!edge.Add && edge.To < 10001 && target.EvolvesFrom is int oldFrom && byId.TryGetValue(oldFrom, out var oldSrc))
                oldSrc.EvolvesTo.Remove(edge.To);
            target.EvolvesFrom = edge.From;
            target.Method = edge.Method;
            var src = Ensure(edge.From);
            if (!src.EvolvesTo.Contains(edge.To)) src.EvolvesTo.Add(edge.To);
        }

        foreach (var fake in fakemon)
        {
            foreach (var to in fake.EvolvesTo ?? [])
            {
                var target = Ensure(to);
                target.EvolvesFrom = fake.Id;
                target.Method = new LsEvolutionMethod { Kind = "other" };
                var src = Ensure(fake.Id);
                if (!src.EvolvesTo.Contains(to)) src.EvolvesTo.Add(to);
            }
        }

        var overrides = GetEvolutionOverrides(packId);
        foreach (var ov in overrides.Where(o => string.Equals(o.Category, "game", StringComparison.OrdinalIgnoreCase)))
        {
            var target = Ensure(ov.To);
            if (target.EvolvesFrom != ov.From)
            {
                if (target.EvolvesFrom is int oldFrom && byId.TryGetValue(oldFrom, out var oldSrc))
                    oldSrc.EvolvesTo.Remove(ov.To);
                target.EvolvesFrom = ov.From;
                var src = Ensure(ov.From);
                if (!src.EvolvesTo.Contains(ov.To)) src.EvolvesTo.Add(ov.To);
            }
            target.Method = ov.Method;
        }

        var imp = ruleset?.RandomizerImpossibleEvos ?? false;
        var easy = ruleset?.RandomizerEasierEvos ?? false;
        var time = ruleset?.RandomizerRemoveTimeEvos ?? false;
        foreach (var ov in overrides)
        {
            var cat = string.IsNullOrWhiteSpace(ov.Category) ? "impossible" : ov.Category;
            if (cat == "game") continue;
            var active = cat switch
            {
                "impossible" => imp,
                "easier" => easy,
                "timeBased" => time,
                _ => false
            };
            if (!active) continue;
            if (byId.TryGetValue(ov.To, out var target) && target.EvolvesFrom == ov.From)
                target.Method = ov.Method;
        }

        return byId.Values.ToList();
    }

    public Dictionary<string, LsTmCompatEntry> GetTmCompatForPack(string packId)
    {
        var game = GetGameInfo(packId);
        if (game is null) return [];
        var packOwn = ReadPackFile<Dictionary<string, LsTmCompatEntry>>(packId, "tm-compat.json");
        if (packOwn is not null) return packOwn;

        var vgTable = ReadGlobalJson(Path.Combine("tm-compat", $"{game.VersionGroup}.json"), new Dictionary<string, LsTmCompatEntry>());
        var rawAdditions = ReadGlobalJson("tutor-additions.json", new Dictionary<string, JsonElement>());
        if (!rawAdditions.TryGetValue(game.VersionGroup, out var extraEl) || extraEl.ValueKind != JsonValueKind.Object)
            return vgTable;
        var extra = JsonSerializer.Deserialize<Dictionary<string, List<int>>>(extraEl.GetRawText(), JsonOptions);
        if (extra is null) return vgTable;

        var merged = new Dictionary<string, LsTmCompatEntry>(vgTable);
        foreach (var (moveSlug, ids) in extra)
        {
            if (merged.TryGetValue(moveSlug, out var existing))
            {
                var combinedTutor = (existing.Tutor ?? []).Concat(ids).Distinct().ToList();
                merged[moveSlug] = existing with { Tutor = combinedTutor };
            }
            else
            {
                merged[moveSlug] = new LsTmCompatEntry { Tutor = [.. ids] };
            }
        }
        return merged;
    }

    public Dictionary<string, LsTmCompatEntry> GetTmCatalog(string machinePackId, string? tutorPackId)
    {
        var machines = GetTmCompatForPack(machinePackId);
        if (string.IsNullOrWhiteSpace(tutorPackId) || tutorPackId == machinePackId)
            return machines;

        var tutors = GetTmCompatForPack(tutorPackId);
        var catalog = machines.Where(kv => kv.Value.Machine is not null)
            .ToDictionary(kv => kv.Key, kv => new LsTmCompatEntry { Machine = kv.Value.Machine });
        foreach (var (slug, entry) in tutors.Where(kv => kv.Value.Tutor is { Count: > 0 }))
            catalog[slug] = new LsTmCompatEntry { Machine = catalog.GetValueOrDefault(slug)?.Machine, Tutor = entry.Tutor };
        return catalog;
    }

    public List<TmLearnerResult> QueryTmLearners(string packId, string moveSlug, IEnumerable<TrackedPokemon> pool) =>
        QueryTmLearners(GetTmCompatForPack(packId).GetValueOrDefault(moveSlug), pool);

    public static List<TmLearnerResult> QueryTmLearners(LsTmCompatEntry? entry, IEnumerable<TrackedPokemon> pool)
    {
        if (entry is null) return [];
        var results = new List<TmLearnerResult>();
        var machineSet = entry.Machine?.Ids.ToHashSet() ?? [];
        var tutorSet = entry.Tutor?.ToHashSet() ?? [];

        foreach (var mon in pool.Where(p => p.Status is "Party" or "Boxed"))
        {
            var methods = new List<string>();
            if (machineSet.Contains(mon.SpeciesId))
                methods.Add(entry.Machine?.Kind ?? "tm");
            if (tutorSet.Contains(mon.SpeciesId))
                methods.Add("tutor");

            if (mon.FusionBodySpeciesId is int bodyId)
            {
                if (machineSet.Contains(bodyId) && !methods.Contains(entry.Machine?.Kind ?? "tm"))
                    methods.Add(entry.Machine?.Kind ?? "tm");
                if (tutorSet.Contains(bodyId) && !methods.Contains("tutor"))
                    methods.Add("tutor");
            }

            if (methods.Count > 0)
            {
                results.Add(new TmLearnerResult(
                    mon.Id,
                    mon.SpeciesId,
                    mon.SpeciesName,
                    mon.Nickname,
                    mon.Status,
                    mon.Level,
                    mon.FusionBodySpeciesId,
                    methods));
            }
        }
        return results;
    }

    public List<EvolutionItemNeeded> ComputeEvolutionItems(Run run)
    {
        var packId = ResolvePackId(run.GameVersion, run.PackId);
        var game = GetGameInfo(packId);
        if (game is null) return [];

        var evos = GetEvolutionsForPack(packId, run.Ruleset).ToDictionary(e => e.Id);
        var packMonIds = GetPokemonForPack(packId).Select(p => p.Id).ToHashSet();
        var itemNames = ReadGlobalJson("items.json", new LsItemsFile()).Items ?? [];
        var packItems = ReadPackFile<Dictionary<string, LsNamedEntry>>(packId, "custom-items.json");
        var allItems = packItems is null ? itemNames : itemNames.Concat(packItems).GroupBy(kv => kv.Key).ToDictionary(g => g.Key, g => g.Last().Value);
        var allPokemon = GetPokemonForPack(packId).ToDictionary(p => p.Id);

        var needed = new List<EvolutionItemNeeded>();
        foreach (var mon in run.Pokemon.Where(p => p.Status is "Party" or "Boxed"))
        {
            CollectForSpecies(mon.SpeciesId, mon, isBody: false);
            if (mon.FusionBodySpeciesId is int bodyId)
                CollectForSpecies(bodyId, mon, isBody: true);
        }
        return needed;

        void CollectForSpecies(int startId, TrackedPokemon mon, bool isBody)
        {
            var seen = new HashSet<int>([startId]);
            var queue = new Queue<int>();
            queue.Enqueue(startId);
            while (queue.Count > 0)
            {
                var fromId = queue.Dequeue();
                if (!evos.TryGetValue(fromId, out var fromEntry)) continue;
                var children = fromEntry.EvolvesTo.Where(id => packMonIds.Contains(id) && seen.Add(id)).ToList();
                var branching = children.Count > 1;
                foreach (var toId in children)
                {
                    queue.Enqueue(toId);
                    if (!evos.TryGetValue(toId, out var toEntry) || toEntry.Method is null) continue;
                    var (itemSlug, kind) = toEntry.Method.Kind switch
                    {
                        "item" when !string.IsNullOrWhiteSpace(toEntry.Method.Item) => (toEntry.Method.Item!, "use"),
                        "levelHeld" when !string.IsNullOrWhiteSpace(toEntry.Method.Item) => (toEntry.Method.Item!, "held"),
                        "trade" when !string.IsNullOrWhiteSpace(toEntry.Method.Item) => (toEntry.Method.Item!, "trade"),
                        _ => (null, null)
                    };
                    if (itemSlug is null || kind is null) continue;
                    var localizedItem = allItems.TryGetValue(itemSlug, out var itemEntry)
                        ? itemEntry.Names
                        : new Dictionary<string, string> { ["en"] = ToTitleCase(itemSlug) };
                    var fromName = allPokemon.TryGetValue(fromId, out var fp)
                        ? fp.Names
                        : new Dictionary<string, string> { ["en"] = $"#{fromId}" };
                    var toName = allPokemon.TryGetValue(toId, out var tp)
                        ? tp.Names
                        : new Dictionary<string, string> { ["en"] = $"#{toId}" };

                    needed.Add(new EvolutionItemNeeded(
                        itemSlug,
                        localizedItem,
                        kind,
                        mon.Id,
                        string.IsNullOrWhiteSpace(mon.Nickname) ? mon.SpeciesName : mon.Nickname,
                        fromId,
                        fromName,
                        toId,
                        toName,
                        branching,
                        isBody));
                }
            }
        }
    }

    public RunStatsResponse ComputeRunStats(Run run)
    {
        var packId = ResolvePackId(run.GameVersion, run.PackId);
        var caps = GetLevelCaps(packId);
        if (!run.Ruleset.IncludeKanto)
            caps = caps.Where(c => !string.Equals(c.Region, "kanto", StringComparison.OrdinalIgnoreCase)).ToList();

        var defeatedByCapId = run.DefeatedBosses
            .Where(d => d.LevelCapId.HasValue)
            .GroupBy(d => d.LevelCapId!.Value)
            .ToDictionary(g => g.Key, g => g.First());

        var orderedCaps = caps.Select(c => new
        {
            Cap = c,
            DefeatedAt = defeatedByCapId.TryGetValue(c.Id, out var rec) ? rec.DefeatedAt : (DateTimeOffset?)null
        }).ToList();

        string SegmentFor(DateTimeOffset at)
        {
            var wonAfter = orderedCaps
                .Where(x => x.DefeatedAt.HasValue && x.DefeatedAt.Value > at)
                .OrderBy(x => x.DefeatedAt!.Value)
                .FirstOrDefault();
            if (wonAfter is not null) return $"cap-{wonAfter.Cap.Id}";
            var nextOpen = orderedCaps.FirstOrDefault(x => !x.DefeatedAt.HasValue);
            return nextOpen is not null ? $"cap-{nextOpen.Cap.Id}" : "end";
        }

        var segments = orderedCaps.Select(c => new RunStatsSegment(
            $"cap-{c.Cap.Id}",
            c.Cap.Id,
            c.Cap.Names,
            c.Cap.MaxLevel,
            c.DefeatedAt,
            0, 0, 0
        )).ToList();
        segments.Add(new RunStatsSegment("end", null, new Dictionary<string, string> { ["en"] = "Post-League" }, null, null, 0, 0, 0));
        var segMap = segments.ToDictionary(s => s.Key);

        int caught = 0, missed = 0, deaths = 0;
        foreach (var enc in run.Encounters)
        {
            var isCatch = enc.Status is "Caught" or "Shiny" or "Gift" or "Static";
            var isMiss = enc.Status is "Missed" or "Fled" or "Killed";
            if (!isCatch && !isMiss) continue;
            if (isCatch) caught++;
            else missed++;

            var at = enc.CaughtAt ?? run.CreatedAt;
            var segKey = SegmentFor(at);
            if (segMap.TryGetValue(segKey, out var seg))
            {
                segMap[segKey] = isCatch
                    ? seg with { Caught = seg.Caught + 1 }
                    : seg with { Missed = seg.Missed + 1 };
            }
        }

        foreach (var dead in run.Pokemon.Where(p => p.Status == "Dead"))
        {
            deaths++;
            var segKey = dead.DeathNextBossCapId is int cid && segMap.ContainsKey($"cap-{cid}")
                ? $"cap-{cid}"
                : SegmentFor(dead.DiedAt ?? run.UpdatedAt);
            if (segMap.TryGetValue(segKey, out var seg))
                segMap[segKey] = seg with { Deaths = seg.Deaths + 1 };
        }

        var totalAttempts = caught + missed;
        var catchRate = totalAttempts > 0 ? Math.Round(100.0 * caught / totalAttempts, 1) : 0.0;

        return new RunStatsResponse(
            run.Outcome,
            run.WonAt,
            run.LostAt,
            caught,
            missed,
            deaths,
            catchRate,
            run.DefeatedBosses.OrderBy(d => d.DefeatedAt).ToList(),
            [.. segMap.Values],
            run.Timeline.OrderByDescending(t => t.CreatedAt).ToList()
        );
    }

    public GamePack? SynthesizeNuzTrackerPack(string versionOrPackId)
    {
        var packId = ResolvePackDir(versionOrPackId) is not null
            ? versionOrPackId
            : ResolvePackId(versionOrPackId);
        var game = GetGameInfo(packId);
        if (game is null) return null;

        var caps = GetLevelCaps(packId);
        var trainersByRoute = GetTrainers(packId);
        var allPokemon = GetAllRawPokemon().ToDictionary(p => p.Id);
        var moves = ReadGlobalJson("moves.json", new Dictionary<string, LsMoveInfo>());
        var abilities = ReadGlobalJson("abilities.json", new LsAbilitiesFile()).Abilities ?? [];
        var items = ReadGlobalJson("items.json", new LsItemsFile()).Items ?? [];

        var trainerByCapId = new Dictionary<int, LsTrainer>();
        foreach (var list in trainersByRoute.Values)
        {
            foreach (var tr in list)
            {
                if (tr.LevelCapId is int cid && !trainerByCapId.ContainsKey(cid))
                    trainerByCapId[cid] = tr;
            }
        }

        var bosses = new List<BossFight>();
        var gymIdx = 0;
        var e4Started = false;
        foreach (var cap in caps)
        {
            var isGym = cap.Kind == "gym" || (cap.Kind is null && cap.Badge is not null);
            var isLeague = cap.Kind == "league" || string.Equals(cap.Location.GetValueOrDefault("en"), "Elite Four", StringComparison.OrdinalIgnoreCase);
            if (isGym) gymIdx++;
            if (isLeague) e4Started = true;

            var badgeIndex = isGym ? gymIdx : isLeague || e4Started ? Math.Max(gymIdx + 1, 9) : gymIdx;
            var category = isGym ? "Gym" : isLeague ? "Elite Four" : "Rival";

            var team = new List<BossPokemon>();
            if (trainerByCapId.TryGetValue(cap.Id, out var tr))
            {
                foreach (var bm in tr.Team)
                {
                    var spName = allPokemon.TryGetValue(bm.PokemonId, out var p)
                        ? p.Names.GetValueOrDefault("en") ?? $"#{bm.PokemonId}"
                        : $"#{bm.PokemonId}";
                    var abName = bm.Ability is not null && abilities.TryGetValue(bm.Ability, out var ab)
                        ? ab.Names.GetValueOrDefault("en") ?? ToTitleCase(bm.Ability)
                        : ToTitleCase(bm.Ability ?? "");
                    var itemName = bm.Item is not null && items.TryGetValue(bm.Item, out var it)
                        ? it.Names.GetValueOrDefault("en") ?? ToTitleCase(bm.Item)
                        : bm.Item is not null ? ToTitleCase(bm.Item) : null;
                    var moveNames = (bm.Moves ?? []).Select(ms =>
                        moves.TryGetValue(ms, out var mv)
                            ? mv.Names.GetValueOrDefault("en") ?? ToTitleCase(ms)
                            : ToTitleCase(ms)).ToArray();

                    team.Add(new BossPokemon
                    {
                        Species = spName,
                        Level = bm.Level,
                        Ability = abName,
                        Item = itemName,
                        Moves = moveNames
                    });
                }
            }

            bosses.Add(new BossFight
            {
                Id = $"ls-{cap.Id}",
                Name = cap.Names.GetValueOrDefault("en") ?? $"Boss #{cap.Id}",
                Title = cap.Location.GetValueOrDefault("en") ?? "",
                Category = category,
                BadgeIndex = badgeIndex,
                LevelCap = cap.MaxLevel ?? 0,
                Team = team
            });
        }

        return new GamePack
        {
            Key = game.Id,
            Title = game.Names.GetValueOrDefault("en") ?? game.Id,
            Generation = game.Generation,
            Versions = [InferGameVersionFromPack(game)],
            Bosses = bosses,
            Guides = []
        };
    }

    public object GetReferenceBundle(string packId, string lang = "en")
    {
        var resolvedId = ResolvePackDir(packId) is not null ? packId : ResolvePackId(packId);
        var game = GetGameInfo(resolvedId) ?? GetGameInfo(DefaultPackId)!;
        var dataGen = game.DataGeneration ?? game.Generation;

        var routes = GetRoutes(resolvedId);
        var levelCaps = GetLevelCaps(resolvedId);
        var encounters = GetEncounters(resolvedId);
        var trainers = GetTrainers(resolvedId);
        var locations = GetLocationsMap(resolvedId);
        var evolutionOverrides = GetEvolutionOverrides(resolvedId);
        var pokemon = GetPokemonForPack(resolvedId);
        var evolutions = GetEvolutionsForPack(resolvedId);

        var catchRatesRaw = ReadGlobalJson("catchrates.json", new List<LsCatchRateEntry>());
        var catchHistory = ReadGlobalJson("catchrate-history.json", new List<LsCatchRateHistoryEntry>())
            .Where(h => dataGen <= h.MaxGeneration)
            .GroupBy(h => h.Id)
            .ToDictionary(g => g.Key, g => g.First().CatchRate);
        var catchRates = catchRatesRaw.ToDictionary(
            c => c.Id,
            c => catchHistory.TryGetValue(c.Id, out var oldRate) ? oldRate : c.CatchRate);
        foreach (var fake in GetAllFakemon().Where(f => f.Pack == (game.FakemonPack ?? game.Id)))
            catchRates[fake.Id] = fake.CatchRate;
        if (!string.IsNullOrWhiteSpace(game.SpeciesData))
        {
            var sFile = ReadGlobalJson<LsSpeciesDataFile>(Path.Combine("shared", $"{game.SpeciesData}-species.json"), new LsSpeciesDataFile());
            foreach (var s in sFile.Species ?? [])
                catchRates[s.Id] = s.CatchRate;
        }

        var moves = BuildMovesForPack(resolvedId, dataGen, lang);
        var tmCompat = GetTmCompatForPack(resolvedId);
        var moveset = GetPackMovesets(resolvedId, game);
        var items = ReadGlobalJson("items.json", new LsItemsFile()).Items ?? [];
        var packItems = ReadPackFile<Dictionary<string, LsNamedEntry>>(resolvedId, "custom-items.json");
        if (packItems is not null)
        {
            items = new Dictionary<string, LsNamedEntry>(items);
            foreach (var (k, v) in packItems) items[k] = v;
        }
        var abilities = ReadGlobalJson("abilities.json", new LsAbilitiesFile()).Abilities ?? [];
        var natures = ReadGlobalJson("natures.json", new LsNaturesFile()).Natures ?? [];

        var effFile = dataGen == 1 ? "effectiveness-gen1.json" : dataGen >= 6 ? "effectiveness-gen6.json" : "effectiveness.json";
        var effectiveness = ReadGlobalJson(effFile, new Dictionary<string, Dictionary<string, double>>());

        Dictionary<int, int>? fusionIfByOurId = null;
        if (game.Fusion is not null)
        {
            var spList = ReadPackFile<List<LsSpeciesAllowEntry>>(resolvedId, "species.json") ?? [];
            fusionIfByOurId = spList.Where(s => s.IfId.HasValue).ToDictionary(s => s.OurId, s => s.IfId!.Value);
        }

        return new
        {
            game,
            dataGeneration = dataGen,
            routes,
            levelCaps,
            encounters,
            trainers,
            locations,
            evolutionOverrides,
            pokemon,
            evolutions,
            catchRates,
            moves,
            moveset,
            tmCompat,
            items,
            abilities,
            natures,
            effectiveness,
            fusionIfByOurId
        };
    }

    public List<DamageMoveOption> GetDamageMoves(string packId, string version, TrackedPokemon mon)
    {
        var game = GetGameInfo(packId);
        var generation = game?.DataGeneration ?? game?.Generation ?? PokedexService.GetGameGeneration(version);
        var moves = BuildMovesForPack(packId, generation, "en");
        var moveKeys = new Dictionary<string, string>(StringComparer.OrdinalIgnoreCase);
        foreach (var (slug, info) in moves)
        {
            moveKeys[MoveKey(slug)] = slug;
            if (info.Names.TryGetValue("en", out var name))
                moveKeys[MoveKey(name)] = slug;
        }

        var selected = new Dictionary<string, DamageMoveOption>(StringComparer.OrdinalIgnoreCase);
        void AddMove(string name)
        {
            var key = MoveKey(name);
            if (moveKeys.TryGetValue(key, out var slug))
            {
                var move = moves[slug];
                var displayName = move.Names.GetValueOrDefault("en", slug);
                var category = move.DamageClass;
                if (generation <= 3 && move.Damaging)
                    category = move.Type is "fire" or "water" or "grass" or "electric" or "ice" or "psychic" or "dragon" or "dark"
                        ? "special" : "physical";
                selected[slug] = new DamageMoveOption(displayName, move.Type, category, move.Power);
            }
            else if (!string.IsNullOrWhiteSpace(name))
                selected.TryAdd(key, new DamageMoveOption(name, null, null, null));
        }

        var movesets = GetPackMovesets(packId, game);
        var compat = GetTmCompatForPack(packId);
        foreach (var speciesId in new int?[] { mon.SpeciesId, mon.FusionBodySpeciesId })
        {
            if (speciesId is not int id) continue;
            var form = id == mon.SpeciesId ? mon.Form : (byte)0;
            if (game?.Kind is null or "official")
            {
                foreach (var move in PokedexService.GetGameLearnMoves(id, form, version))
                    AddMove(move);
            }
            if (movesets.TryGetValue(id.ToString(), out var levelUp))
            {
                foreach (var row in levelUp)
                {
                    if (row.ValueKind == JsonValueKind.Array && row.GetArrayLength() > 1 &&
                        row[1].ValueKind == JsonValueKind.String && row[1].GetString() is { } slug)
                        AddMove(slug);
                }
            }
            foreach (var (slug, entry) in compat)
            {
                if (entry.Machine?.Ids.Contains(id) == true || entry.Tutor?.Contains(id) == true)
                    AddMove(slug);
            }
        }
        foreach (var move in mon.Moves)
            AddMove(move);
        return selected.Values.OrderBy(m => m.Name, StringComparer.OrdinalIgnoreCase).ToList();
    }

    private static string MoveKey(string name) =>
        string.Concat(name.Where(char.IsLetterOrDigit));

    private Dictionary<string, List<JsonElement>> GetPackMovesets(string packId, LsGameInfo? game) =>
        ReadPackFile<Dictionary<string, List<JsonElement>>>(packId, "movesets.json")
        ?? (game is null ? [] : ReadGlobalJson(Path.Combine("movesets", $"{game.VersionGroup}.json"), new Dictionary<string, List<JsonElement>>()));

    private Dictionary<string, LsMoveResolved> BuildMovesForPack(string packId, int dataGen, string lang)
    {
        var rawMoves = ReadGlobalJson("moves.json", new Dictionary<string, LsMoveInfo>());
        var nameHistory = ReadGlobalJson("move-name-history.json", new List<LsMoveNameHistoryEntry>());
        var typeHistory = ReadGlobalJson("move-type-history.json", new List<LsMoveTypeHistoryEntry>());
        var statHistory = ReadGlobalJson("move-stat-history.json", new List<LsMoveStatHistoryEntry>())
            .GroupBy(s => s.Slug)
            .ToDictionary(g => g.Key, g => g.ToList());
        var packMoves = ReadPackFile<Dictionary<string, LsMoveInfo>>(packId, "custom-moves.json");
        var moveOverrides = ReadPackFile<Dictionary<string, LsMoveOverride>>(packId, "move-overrides.json");

        var outMoves = new Dictionary<string, LsMoveResolved>(rawMoves.Count);
        foreach (var (slug, info) in rawMoves)
        {
            var names = info.Names;
            var nh = nameHistory.FirstOrDefault(h => h.Slug == slug && dataGen <= h.MaxGeneration && dataGen >= (h.MinGeneration ?? 0));
            if (nh is not null)
            {
                names = new Dictionary<string, string>(names);
                foreach (var (k, v) in nh.Names) names[k] = v;
            }
            var th = typeHistory.FirstOrDefault(h => h.Slug == slug && dataGen <= h.MaxGeneration);
            var moveType = th?.Type ?? info.Type;
            var pastList = info.Past ?? [];
            if (statHistory.TryGetValue(slug, out var fixes))
                pastList = [.. pastList, .. fixes.Select(f => new LsMovePastValue { MaxGeneration = f.MaxGeneration, Power = f.Power, Accuracy = f.Accuracy, Pp = f.Pp, EffectChance = f.EffectChance })];

            int? power = info.Power;
            int? accuracy = info.Accuracy;
            int? pp = info.Pp;
            foreach (var p in pastList.Where(p => dataGen <= p.MaxGeneration).OrderBy(p => p.MaxGeneration))
            {
                if (p.Power.HasValue) { power = p.Power; break; }
            }
            foreach (var p in pastList.Where(p => dataGen <= p.MaxGeneration).OrderBy(p => p.MaxGeneration))
            {
                if (p.Accuracy.HasValue) { accuracy = p.Accuracy; break; }
            }
            foreach (var p in pastList.Where(p => dataGen <= p.MaxGeneration).OrderBy(p => p.MaxGeneration))
            {
                if (p.Pp.HasValue) { pp = p.Pp; break; }
            }

            if (moveOverrides is not null && moveOverrides.TryGetValue(slug, out var ov))
            {
                if (!string.IsNullOrWhiteSpace(ov.Type)) moveType = ov.Type;
                if (ov.Power.HasValue) power = ov.Power;
                if (ov.Accuracy.HasValue)
                    accuracy = ov.Accuracy.Value.ValueKind == JsonValueKind.Number ? ov.Accuracy.Value.GetInt32() : null;
                if (ov.Pp.HasValue) pp = ov.Pp;
            }

            var dmgClass = moveOverrides is not null && moveOverrides.TryGetValue(slug, out var ov2) && !string.IsNullOrWhiteSpace(ov2.DamageClass)
                ? ov2.DamageClass!
                : info.DamageClass ?? (info.Damaging ? "physical" : "status");
            var damaging = dmgClass != "status";

            var flavor = info.Flavor?.GetValueOrDefault(lang)
                ?? info.Flavor?.GetValueOrDefault("en")
                ?? info.Flavor?.GetValueOrDefault("de");

            outMoves[slug] = new LsMoveResolved(moveType, damaging, dmgClass, power, accuracy, pp, names, flavor);
        }

        if (packMoves is not null)
        {
            foreach (var (slug, pm) in packMoves)
            {
                var flavor = pm.Flavor?.GetValueOrDefault(lang) ?? pm.Flavor?.GetValueOrDefault("en");
                outMoves[slug] = new LsMoveResolved(pm.Type, pm.Damaging, pm.DamageClass ?? (pm.Damaging ? "physical" : "status"), pm.Power, pm.Accuracy, pm.Pp, pm.Names, flavor);
            }
        }

        return outMoves;
    }

    public (List<PackValidationIssue> Issues, string? SavedPackId) ValidateAndSaveCustomPack(JsonElement bundle)
    {
        var issues = ValidateCustomBundle(bundle);
        if (issues.Any(i => i.Level == "error"))
            return (issues, null);

        var game = bundle.GetProperty("game");
        var id = game.GetProperty("id").GetString()!;
        var targetDir = Path.Combine(CustomGamesDir, id);
        Directory.CreateDirectory(targetDir);

        void WriteAtomic(string fileName, JsonElement element)
        {
            var target = Path.Combine(targetDir, fileName);
            var tmp = target + ".tmp";
            File.WriteAllText(tmp, JsonSerializer.Serialize(element, new JsonSerializerOptions { WriteIndented = true }));
            File.Move(tmp, target, overwrite: true);
        }

        WriteAtomic("game.json", game);
        WriteAtomic("routes.json", bundle.GetProperty("routes"));
        WriteAtomic("levelcaps.json", bundle.GetProperty("levelcaps"));

        void WriteOptional(string propName, string fileName)
        {
            var path = Path.Combine(targetDir, fileName);
            if (bundle.TryGetProperty(propName, out var el) && el.ValueKind is JsonValueKind.Array or JsonValueKind.Object)
                WriteAtomic(fileName, el);
            else if (File.Exists(path))
                File.Delete(path);
        }

        WriteOptional("evolutionOverrides", "evolution-overrides.json");
        WriteOptional("encounters", "encounters.json");
        WriteOptional("trainers", "trainers.json");

        return (issues, id);
    }

    public List<PackValidationIssue> ValidateCustomBundle(JsonElement bundle)
    {
        var issues = new List<PackValidationIssue>();
        if (bundle.ValueKind != JsonValueKind.Object)
        {
            issues.Add(new("error", "bundle", "", "Pack bundle must be a JSON object."));
            return issues;
        }

        if (!bundle.TryGetProperty("format", out var fmt) || fmt.GetString() != "lockstep-game-pack")
            issues.Add(new("error", "bundle", "format", "Expected \"format\": \"lockstep-game-pack\"."));
        if (!bundle.TryGetProperty("version", out var ver) || ver.ValueKind != JsonValueKind.Number || ver.GetInt32() != 1)
            issues.Add(new("error", "bundle", "version", "Supported bundle version is 1."));

        if (!bundle.TryGetProperty("game", out var game) || game.ValueKind != JsonValueKind.Object)
        {
            issues.Add(new("error", "game", "", "Missing game metadata object."));
            return issues;
        }

        var builtInIds = IsAvailable && Directory.Exists(Path.Combine(LockstepDataDir, "games"))
            ? Directory.EnumerateDirectories(Path.Combine(LockstepDataDir, "games")).Select(Path.GetFileName).ToHashSet(StringComparer.Ordinal)
            : [];

        var id = game.TryGetProperty("id", out var idEl) && idEl.ValueKind == JsonValueKind.String ? idEl.GetString() : null;
        if (string.IsNullOrWhiteSpace(id) || !IsValidPackId(id))
            issues.Add(new("error", "game", "id", "id must use lowercase letters, digits, and hyphens only."));
        else
        {
            if (!id.StartsWith(CustomPackPrefix, StringComparison.Ordinal))
                issues.Add(new("error", "game", "id", $"Imported packs must start with \"{CustomPackPrefix}\" (e.g. \"{CustomPackPrefix}{id}\")."));
            if (builtInIds.Contains(id))
                issues.Add(new("error", "game", "id", $"\"{id}\" conflicts with a built-in pack."));
        }

        if (!game.TryGetProperty("generation", out var genEl) || genEl.ValueKind != JsonValueKind.Number || genEl.GetInt32() is < 1 or > 9)
            issues.Add(new("error", "game", "generation", "generation must be an integer 1..9."));

        if (!game.TryGetProperty("dexLimit", out var dexEl) || dexEl.ValueKind != JsonValueKind.Number || dexEl.GetInt32() is < 1 or > 1025)
            issues.Add(new("error", "game", "dexLimit", "dexLimit must be between 1 and 1025."));

        if (!game.TryGetProperty("spriteSet", out var ssEl) || !ValidSpriteSets.Contains(ssEl.GetString() ?? ""))
            issues.Add(new("error", "game", "spriteSet", $"spriteSet must be one of {string.Join(", ", ValidSpriteSets)}."));

        if (!game.TryGetProperty("names", out var gNames) || gNames.ValueKind != JsonValueKind.Object || !HasText(gNames, "en"))
            issues.Add(new("error", "game", "names.en", "English game name is required."));

        var routeIds = new HashSet<int>();
        if (!bundle.TryGetProperty("routes", out var routes) || routes.ValueKind != JsonValueKind.Array || routes.GetArrayLength() == 0)
        {
            issues.Add(new("error", "routes", "", "routes must be a non-empty array."));
        }
        else
        {
            var idx = 0;
            foreach (var r in routes.EnumerateArray())
            {
                if (r.ValueKind != JsonValueKind.Object || !r.TryGetProperty("id", out var ridEl) || ridEl.ValueKind != JsonValueKind.Number || !routeIds.Add(ridEl.GetInt32()))
                    issues.Add(new("error", "routes", $"routes[{idx}].id", "Each route must have a unique integer id."));
                if (!r.TryGetProperty("names", out var rNames) || !HasText(rNames, "en"))
                    issues.Add(new("error", "routes", $"routes[{idx}].names.en", "Route English name is required."));
                var rType = r.TryGetProperty("type", out var rt) ? rt.GetString() : null;
                if (rType is not ("route" or "static"))
                    issues.Add(new("error", "routes", $"routes[{idx}].type", "Route type must be \"route\" or \"static\"."));
                idx++;
            }
        }

        if (!bundle.TryGetProperty("levelcaps", out var caps) || caps.ValueKind != JsonValueKind.Array || caps.GetArrayLength() == 0)
        {
            issues.Add(new("error", "levelcaps", "", "levelcaps must be a non-empty array."));
        }
        else
        {
            var capIds = new HashSet<int>();
            var idx = 0;
            foreach (var c in caps.EnumerateArray())
            {
                if (c.ValueKind != JsonValueKind.Object || !c.TryGetProperty("id", out var cidEl) || cidEl.ValueKind != JsonValueKind.Number || !capIds.Add(cidEl.GetInt32()))
                    issues.Add(new("error", "levelcaps", $"levelcaps[{idx}].id", "Each levelcap must have a unique integer id."));
                if (!c.TryGetProperty("names", out var cNames) || !HasText(cNames, "en"))
                    issues.Add(new("error", "levelcaps", $"levelcaps[{idx}].names.en", "Boss name (en) is required."));
                if (c.TryGetProperty("max_level", out var ml) && ml.ValueKind != JsonValueKind.Null)
                {
                    if (ml.ValueKind != JsonValueKind.Number || ml.GetInt32() is < 1 or > 100)
                        issues.Add(new("error", "levelcaps", $"levelcaps[{idx}].max_level", "max_level must be 1..100 or null."));
                }
                idx++;
            }
        }

        return issues;
    }

    public bool DeleteCustomPack(string packId)
    {
        if (!IsValidPackId(packId) || !packId.StartsWith(CustomPackPrefix, StringComparison.Ordinal))
            return false;
        var dir = Path.Combine(CustomGamesDir, packId);
        if (!Directory.Exists(dir)) return false;
        Directory.Delete(dir, recursive: true);
        return true;
    }

    public Dictionary<string, object?>? ReadCustomPackBundle(string packId)
    {
        if (!IsValidPackId(packId) || !packId.StartsWith(CustomPackPrefix, StringComparison.Ordinal))
            return null;
        var dir = Path.Combine(CustomGamesDir, packId);
        if (!Directory.Exists(dir) || !File.Exists(Path.Combine(dir, "game.json"))) return null;

        object? ReadRaw(string file) =>
            File.Exists(Path.Combine(dir, file))
                ? JsonSerializer.Deserialize<JsonElement>(File.ReadAllText(Path.Combine(dir, file)))
                : null;

        var result = new Dictionary<string, object?>
        {
            ["format"] = "lockstep-game-pack",
            ["version"] = 1,
            ["game"] = ReadRaw("game.json"),
            ["routes"] = ReadRaw("routes.json"),
            ["levelcaps"] = ReadRaw("levelcaps.json")
        };
        if (ReadRaw("evolution-overrides.json") is { } eo) result["evolutionOverrides"] = eo;
        if (ReadRaw("encounters.json") is { } enc) result["encounters"] = enc;
        if (ReadRaw("trainers.json") is { } tr) result["trainers"] = tr;
        return result;
    }

    private static bool HasText(JsonElement obj, string prop) =>
        obj.ValueKind == JsonValueKind.Object &&
        obj.TryGetProperty(prop, out var val) &&
        val.ValueKind == JsonValueKind.String &&
        !string.IsNullOrWhiteSpace(val.GetString());

    private static string ToTitleCase(string slug) =>
        string.Join(' ', slug.Split('-', StringSplitOptions.RemoveEmptyEntries)
            .Select(w => char.ToUpperInvariant(w[0]) + w[1..]));
}

// ---------- DTOs & JSON Models ----------

public sealed class LsGameInfo
{
    public string Id { get; set; } = "";
    public int Sort { get; set; }
    public string? Kind { get; set; }
    public int Generation { get; set; } = 3;
    public int? DataGeneration { get; set; }
    public int DexLimit { get; set; } = 386;
    public string SpriteSet { get; set; } = "emerald";
    public string VersionGroup { get; set; } = "emerald";
    public string? TrainerSet { get; set; }
    public string? CatchEngine { get; set; }
    public List<string>? MissingBalls { get; set; }
    public bool RegionalForms { get; set; }
    public bool Species { get; set; }
    public string? NameLang { get; set; }
    public string? SpeciesData { get; set; }
    public string? FakemonPack { get; set; }
    public LsFusionConfig? Fusion { get; set; }
    public Dictionary<string, string> Names { get; set; } = [];
}

public sealed class LsFusionConfig
{
    public string SpriteBase { get; set; } = "";
    public string CustomPath { get; set; } = "custom";
    public string GeneratedPath { get; set; } = "generated";
}

public sealed class LsGamePackSummary
{
    public string Id { get; set; } = "";
    public int Sort { get; set; }
    public string Kind { get; set; } = "official";
    public int Generation { get; set; }
    public int DataGeneration { get; set; }
    public int DexLimit { get; set; }
    public string SpriteSet { get; set; } = "emerald";
    public string VersionGroup { get; set; } = "emerald";
    public string? TrainerSet { get; set; }
    public string? CatchEngine { get; set; }
    public List<string> MissingBalls { get; set; } = [];
    public bool RegionalForms { get; set; }
    public bool SpeciesAllowlist { get; set; }
    public string? NameLang { get; set; }
    public string? SpeciesData { get; set; }
    public string? FakemonPack { get; set; }
    public LsFusionConfig? Fusion { get; set; }
    public Dictionary<string, string> Names { get; set; } = [];
    public string GameVersion { get; set; } = "E";
    public List<string> EvolutionOverrideCategories { get; set; } = [];
    public bool HasEncounters { get; set; }
    public bool HasTrainers { get; set; }
    public bool HasLocations { get; set; }
    public bool IsCustom { get; set; }
}

public sealed class LsRoute
{
    public int Id { get; set; }
    public Dictionary<string, string> Names { get; set; } = [];
    public string Type { get; set; } = "route";
    public bool Postgame { get; set; }
    public string? Region { get; set; }
}

public sealed class LsLevelCap
{
    public int Id { get; set; }
    public Dictionary<string, string> Names { get; set; } = [];
    public Dictionary<string, string> Location { get; set; } = [];
    public Dictionary<string, string>? Badge { get; set; }
    [JsonPropertyName("max_level")]
    public int? MaxLevel { get; set; }
    public string? Sprite { get; set; }
    public string? Region { get; set; }
    public string? Kind { get; set; }
}

public sealed class LsLocationsFile
{
    public Dictionary<string, int[]> Locations { get; set; } = [];
}

public sealed class LsEncounterSlot
{
    public string Method { get; set; } = "walk";
    public int PokemonId { get; set; }
    public int MinLevel { get; set; }
    public int MaxLevel { get; set; }
    public double? Chance { get; set; }
    public string? Time { get; set; }
    public string? Season { get; set; }
    public string? Version { get; set; }
    public Dictionary<string, string>? Area { get; set; }
}

public sealed class LsTrainer
{
    public Dictionary<string, string> Name { get; set; } = [];
    public Dictionary<string, string>? Class { get; set; }
    public Dictionary<string, string>? Partner { get; set; }
    public int? LevelCapId { get; set; }
    public int? GameTrainerId { get; set; }
    public string? Variant { get; set; }
    public bool Double { get; set; }
    public bool Optional { get; set; }
    public List<LsTrainerMon> Team { get; set; } = [];
}

public sealed class LsTrainerMon
{
    public int PokemonId { get; set; }
    public int? BodyId { get; set; }
    public int Level { get; set; }
    public List<string>? Moves { get; set; }
    public string? Item { get; set; }
    public string? Ability { get; set; }
    public string? Nature { get; set; }
}

public sealed record LsPokemonStats
{
    [JsonPropertyName("KP")]
    public int Kp { get; init; }
    [JsonPropertyName("Ang.")]
    public int Ang { get; init; }
    [JsonPropertyName("Vert.")]
    public int Vert { get; init; }
    [JsonPropertyName("Sp.-A.")]
    public int SpA { get; init; }
    [JsonPropertyName("Sp.-V.")]
    public int SpD { get; init; }
    [JsonPropertyName("Init.")]
    public int Init { get; init; }
    [JsonPropertyName("Summe")]
    public int Summe { get; init; }
    [JsonPropertyName("Spezial")]
    public int? Spezial { get; init; }
}

public sealed record LsPokemon
{
    public int Id { get; init; }
    public Dictionary<string, string> Names { get; init; } = [];
    public List<string> Types { get; init; } = [];
    [JsonPropertyName("family_id")]
    public int FamilyId { get; init; }
    public LsPokemonStats Stats { get; init; } = new();
    public bool Legendary { get; init; }
    public double? Weight { get; init; }
    public int? BaseId { get; init; }
    public Dictionary<string, string>? FormNames { get; init; }
    public int? Since { get; init; }
    public bool? Regional { get; init; }
}

public sealed class LsFakemonFile
{
    public List<LsFakemon>? Fakemon { get; set; }
}

public sealed class LsFakemon
{
    public int Id { get; set; }
    public string Pack { get; set; } = "";
    public string Alias { get; set; } = "";
    public Dictionary<string, string> Names { get; set; } = [];
    public List<string> Types { get; set; } = [];
    [JsonPropertyName("family_id")]
    public int FamilyId { get; set; }
    public LsPokemonStats Stats { get; set; } = new();
    public bool Legendary { get; set; }
    public int CatchRate { get; set; }
    public int? BaseId { get; set; }
    public Dictionary<string, string>? FormNames { get; set; }
    public List<int>? EvolvesTo { get; set; }
}

public sealed class LsPokemonHistoryEntry
{
    public int Id { get; set; }
    public int MaxGeneration { get; set; }
    public List<string>? Types { get; set; }
    public Dictionary<string, int>? Stats { get; set; }
}

public sealed class LsSpeciesAllowEntry
{
    public int? IfId { get; set; }
    public int OurId { get; set; }
}

public sealed class LsSpeciesDataFile
{
    public List<LsSpeciesDataEntry>? Species { get; set; }
}

public sealed class LsSpeciesDataEntry
{
    public int Id { get; set; }
    public string Name { get; set; } = "";
    public List<string> Types { get; set; } = [];
    public LsPokemonStats Stats { get; set; } = new();
    public int CatchRate { get; set; }
    public double Weight { get; set; }
}

public sealed class LsEvolutionMethod
{
    public string Kind { get; set; } = "level";
    public int? Level { get; set; }
    public string? Item { get; set; }
    public string? Time { get; set; }
    public string? Name { get; set; }
    public string? Move { get; set; }
    public string? Species { get; set; }
    public string? Location { get; set; }
    public string? Note { get; set; }
}

public sealed class LsEvolutionEntry
{
    public int Id { get; set; }
    public int? EvolvesFrom { get; set; }
    public List<int> EvolvesTo { get; set; } = [];
    public LsEvolutionMethod? Method { get; set; }
}

public sealed class LsEvolutionOverride
{
    public int From { get; set; }
    public int To { get; set; }
    public string? Category { get; set; }
    public LsEvolutionMethod Method { get; set; } = new();
}

public sealed class LsFormEvolutionFile
{
    public List<LsFormEvolutionEdge>? Edges { get; set; }
}

public sealed class LsFormEvolutionEdge
{
    public int From { get; set; }
    public int To { get; set; }
    public LsEvolutionMethod Method { get; set; } = new();
    public bool Add { get; set; }
}

public sealed class LsCatchRateEntry
{
    public int Id { get; set; }
    [JsonPropertyName("catch_rate")]
    public int CatchRate { get; set; }
}

public sealed class LsCatchRateHistoryEntry
{
    public int Id { get; set; }
    public int CatchRate { get; set; }
    public int MaxGeneration { get; set; }
}

public sealed class LsMoveInfo
{
    public string Type { get; set; } = "normal";
    public bool Damaging { get; set; }
    public string? DamageClass { get; set; }
    public int? Power { get; set; }
    public int? Accuracy { get; set; }
    public int? Pp { get; set; }
    public int? EffectChance { get; set; }
    public Dictionary<string, string> Names { get; set; } = [];
    public Dictionary<string, string>? Flavor { get; set; }
    public List<LsMovePastValue>? Past { get; set; }
}

public sealed class LsMovePastValue
{
    public int MaxGeneration { get; set; }
    public int? Power { get; set; }
    public int? Accuracy { get; set; }
    public int? Pp { get; set; }
    public int? EffectChance { get; set; }
}

public sealed class LsMoveTypeHistoryEntry
{
    public string Slug { get; set; } = "";
    public string Type { get; set; } = "";
    public int MaxGeneration { get; set; }
}

public sealed class LsMoveNameHistoryEntry
{
    public string Slug { get; set; } = "";
    public Dictionary<string, string> Names { get; set; } = [];
    public int MaxGeneration { get; set; }
    public int? MinGeneration { get; set; }
}

public sealed class LsMoveStatHistoryEntry
{
    public string Slug { get; set; } = "";
    public int MaxGeneration { get; set; }
    public int? Power { get; set; }
    public int? Accuracy { get; set; }
    public int? Pp { get; set; }
    public int? EffectChance { get; set; }
}

public sealed class LsMoveOverride
{
    public string? Type { get; set; }
    public int? Power { get; set; }
    public JsonElement? Accuracy { get; set; }
    public int? Pp { get; set; }
    public string? DamageClass { get; set; }
}

public sealed record LsMoveResolved(
    string Type,
    bool Damaging,
    string DamageClass,
    int? Power,
    int? Accuracy,
    int? Pp,
    Dictionary<string, string> Names,
    string? Flavor
);

public sealed record LsTmCompatEntry
{
    public LsMachineEntry? Machine { get; init; }
    public List<int>? Tutor { get; init; }
}

public sealed class LsMachineEntry
{
    public string Kind { get; set; } = "tm";
    public List<int> Ids { get; set; } = [];
}

public sealed class LsItemsFile
{
    public Dictionary<string, LsNamedEntry>? Items { get; set; }
}

public sealed class LsAbilitiesFile
{
    public Dictionary<string, LsNamedEntry>? Abilities { get; set; }
}

public sealed class LsNaturesFile
{
    public Dictionary<string, LsNatureEntry>? Natures { get; set; }
}

public sealed class LsNamedEntry
{
    public Dictionary<string, string> Names { get; set; } = [];
}

public sealed class LsNatureEntry
{
    public Dictionary<string, string> Names { get; set; } = [];
    public string? Up { get; set; }
    public string? Down { get; set; }
}

public sealed class LsGen3SpeciesFile
{
    public Dictionary<string, int>? InternalToNational { get; set; }
}

public sealed record PackValidationIssue(string Level, string File, string At, string Message);

public sealed record TmLearnerResult(
    string PokemonId,
    int SpeciesId,
    string SpeciesName,
    string Nickname,
    string Status,
    int Level,
    int? FusionBodySpeciesId,
    List<string> Methods
);

public sealed record EvolutionItemNeeded(
    string ItemSlug,
    Dictionary<string, string> ItemNames,
    string Kind,
    string PokemonId,
    string PokemonDisplayName,
    int FromId,
    Dictionary<string, string> FromNames,
    int ToId,
    Dictionary<string, string> ToNames,
    bool Alternative,
    bool IsFusionBody
);

public sealed record RunStatsSegment(
    string Key,
    int? CapId,
    Dictionary<string, string> Names,
    int? LevelCap,
    DateTimeOffset? DefeatedAt,
    int Caught,
    int Missed,
    int Deaths
);

public sealed record RunStatsResponse(
    string Outcome,
    DateTimeOffset? WonAt,
    DateTimeOffset? LostAt,
    int Caught,
    int Missed,
    int Deaths,
    double CatchRate,
    List<DefeatedBossRecord> HallOfFame,
    List<RunStatsSegment> Segments,
    List<RunTimelineEvent> Timeline
);
