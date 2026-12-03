using System.Text.Json;

namespace NuzTracker.Api;

public sealed class GameData
{
    private readonly Dictionary<string, GamePack> _byVersion = new(StringComparer.OrdinalIgnoreCase);
    private readonly List<GamePack> _packs = [];
    private readonly LockstepDataService? _lockstep;
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public GameData(string? dataDir = null, LockstepDataService? lockstep = null)
    {
        _lockstep = lockstep;
        var dir = dataDir ?? LocateDataDir();
        if (dir is null || !Directory.Exists(dir)) return;

        foreach (var file in Directory.EnumerateFiles(dir, "*.json"))
        {
            var pack = JsonSerializer.Deserialize<GamePack>(File.ReadAllText(file), JsonOptions);
            if (pack is null) continue;
            _packs.Add(pack);
            foreach (var v in pack.Versions)
                _byVersion[v] = pack;
        }
    }

    public IReadOnlyList<GamePack> AllPacks => _packs;

    public GamePack? GetPack(string? versionOrPackId)
    {
        if (string.IsNullOrWhiteSpace(versionOrPackId)) return null;
        if (_byVersion.TryGetValue(versionOrPackId, out var byVer)) return byVer;
        var byKey = _packs.FirstOrDefault(p => string.Equals(p.Key, versionOrPackId, StringComparison.OrdinalIgnoreCase));
        if (byKey is not null) return byKey;
        return _lockstep?.SynthesizeNuzTrackerPack(versionOrPackId);
    }

    public int? GetNextLevelCap(string? versionOrPackId, int badgesCount)
    {
        var pack = GetPack(versionOrPackId);
        if (pack is null) return null;
        return pack.Bosses.FirstOrDefault(b => b.BadgeIndex > badgesCount && b.LevelCap > 0)?.LevelCap;
    }

    private static string? LocateDataDir()
    {
        var current = new DirectoryInfo(AppContext.BaseDirectory);
        for (var i = 0; i < 6 && current is not null; i++)
        {
            var candidate = Path.Combine(current.FullName, "data", "games");
            if (Directory.Exists(candidate)) return candidate;
            current = current.Parent;
        }
        var cwd = Path.Combine(Directory.GetCurrentDirectory(), "data", "games");
        return Directory.Exists(cwd) ? cwd : null;
    }
}
