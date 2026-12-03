using System.Collections.Concurrent;

namespace NuzTracker.Api;

public sealed class SpriteCacheService
{
    private const string PokeApiSpritesBase = "https://raw.githubusercontent.com/PokeAPI/sprites/master/sprites";
    private const string InfiniteFusionItemsBase = "https://raw.githubusercontent.com/infinitefusion/infinitefusion-e18/HEAD/Graphics/Items";

    private static readonly Dictionary<string, (string Path, int MaxId, string? FallbackPath)> SpriteSets = new(StringComparer.OrdinalIgnoreCase)
    {
        ["red-blue"] = ("versions/generation-i/red-blue/transparent", 151, null),
        ["crystal"] = ("versions/generation-ii/crystal/transparent", 251, null),
        ["emerald"] = ("versions/generation-iii/emerald", 386, "versions/generation-iii/firered-leafgreen"),
        ["firered-leafgreen"] = ("versions/generation-iii/firered-leafgreen", 386, null),
        ["platinum"] = ("versions/generation-iv/platinum", 493, null),
        ["heartgold-soulsilver"] = ("versions/generation-iv/heartgold-soulsilver", 493, null),
        ["black-white"] = ("versions/generation-v/black-white", 649, null),
        ["modern"] = ("", 1025, null)
    };

    private static readonly Dictionary<string, string> InfiniteFusionBalls = new(StringComparer.OrdinalIgnoreCase)
    {
        ["gender"] = "GENDERBALL",
        ["boost"] = "TRADEBALL",
        ["ability"] = "ABILITYBALL",
        ["virus"] = "VIRUSBALL",
        ["glitter"] = "SHINYBALL",
        ["perfect"] = "PERFECTBALL",
        ["toxic"] = "TOXICBALL",
        ["spark"] = "SPARKBALL",
        ["scorch"] = "SCORCHBALL",
        ["frost"] = "FROSTBALL",
        ["pure"] = "PUREBALL",
        ["status"] = "STATUSBALL",
        ["candy"] = "CANDYBALL",
        ["rocket"] = "ROCKETBALL",
        ["fusion"] = "FUSIONBALL"
    };

    private readonly string _cacheDir;
    private readonly HttpClient _http;
    private readonly ConcurrentDictionary<string, SemaphoreSlim> _locks = new();

    public SpriteCacheService(string? cacheDir = null, HttpClient? http = null)
    {
        _cacheDir = cacheDir ?? LocateCacheDir();
        _http = http ?? new HttpClient { Timeout = TimeSpan.FromSeconds(10) };
    }

    private static string LocateCacheDir()
    {
        var env = Environment.GetEnvironmentVariable("NUZTRACKER_SPRITES_CACHE_DIR");
        if (!string.IsNullOrWhiteSpace(env)) return Path.GetFullPath(env);

        var current = new DirectoryInfo(AppContext.BaseDirectory);
        for (var i = 0; i < 8 && current is not null; i++)
        {
            if (Directory.Exists(Path.Combine(current.FullName, "data")))
                return Path.Combine(current.FullName, "data", "sprites-cache");
            current = current.Parent;
        }
        return Path.Combine(Directory.GetCurrentDirectory(), "data", "sprites-cache");
    }

    public async Task<byte[]?> GetPokemonSpriteAsync(int speciesId, string? spriteSet = null, bool shiny = false, CancellationToken ct = default)
    {
        if (speciesId <= 0) return null;
        var setKey = !string.IsNullOrWhiteSpace(spriteSet) && SpriteSets.ContainsKey(spriteSet) ? spriteSet.ToLowerInvariant() : "modern";
        var cacheSubPath = shiny
            ? Path.Combine("pokemon", setKey, "shiny", $"{speciesId}.png")
            : Path.Combine("pokemon", setKey, $"{speciesId}.png");

        var urls = BuildPokemonUrls(speciesId, setKey, shiny);
        return await GetOrFetchAsync(cacheSubPath, urls, ct);
    }

    public async Task<byte[]?> GetFusionSpriteAsync(int headId, int bodyId, LockstepDataService data, string packId = "infinite-fusion-classic", CancellationToken ct = default)
    {
        if (headId <= 0 || bodyId <= 0) return null;
        var game = data.GetGameInfo(packId) ?? data.GetGameInfo("infinite-fusion-classic");
        if (game?.Fusion is null) return null;

        // Resolve ifId from species.json via LockstepDataService
        var headIf = ResolveInfiniteFusionId(data, game.Id, headId);
        var bodyIf = ResolveInfiniteFusionId(data, game.Id, bodyId);
        if (headIf is null || bodyIf is null) return null;

        var cacheSubPath = Path.Combine("fusion", $"{headIf}.{bodyIf}.png");
        var urls = new[]
        {
            $"{game.Fusion.SpriteBase.TrimEnd('/')}/{game.Fusion.CustomPath}/{headIf}.{bodyIf}.png",
            $"{game.Fusion.SpriteBase.TrimEnd('/')}/{game.Fusion.GeneratedPath}/{headIf}.{bodyIf}.png"
        };
        return await GetOrFetchAsync(cacheSubPath, urls, ct);
    }

    public async Task<byte[]?> GetBallSpriteAsync(string ballId, CancellationToken ct = default)
    {
        if (string.IsNullOrWhiteSpace(ballId) || !ballId.All(char.IsLetterOrDigit)) return null;
        var clean = ballId.ToLowerInvariant();
        var cacheSubPath = Path.Combine("balls", $"{clean}.png");
        var url = InfiniteFusionBalls.TryGetValue(clean, out var ifFile)
            ? $"{InfiniteFusionItemsBase}/{ifFile}.png"
            : $"{PokeApiSpritesBase}/items/{clean}-ball.png";
        return await GetOrFetchAsync(cacheSubPath, [url], ct);
    }

    private static int? ResolveInfiniteFusionId(LockstepDataService data, string packId, int ourId)
    {
        var dir = Path.Combine(data.LockstepDataDir, "games", packId);
        var speciesPath = Path.Combine(dir, "species.json");
        if (!File.Exists(speciesPath)) return ourId;
        var entries = System.Text.Json.JsonSerializer.Deserialize<List<LsSpeciesAllowEntry>>(
            File.ReadAllText(speciesPath),
            new System.Text.Json.JsonSerializerOptions(System.Text.Json.JsonSerializerDefaults.Web));
        var match = entries?.FirstOrDefault(e => e.OurId == ourId);
        return match?.IfId ?? ourId;
    }

    private static List<string> BuildPokemonUrls(int speciesId, string setKey, bool shiny)
    {
        var urls = new List<string>();
        var cfg = SpriteSets.GetValueOrDefault(setKey, SpriteSets["modern"]);
        string FormatUrl(string path) =>
            string.IsNullOrEmpty(path)
                ? (shiny ? $"{PokeApiSpritesBase}/pokemon/shiny/{speciesId}.png" : $"{PokeApiSpritesBase}/pokemon/{speciesId}.png")
                : (shiny ? $"{PokeApiSpritesBase}/pokemon/{path}/shiny/{speciesId}.png" : $"{PokeApiSpritesBase}/pokemon/{path}/{speciesId}.png");

        if (speciesId <= cfg.MaxId && !string.IsNullOrEmpty(cfg.Path))
            urls.Add(FormatUrl(cfg.Path));
        if (speciesId >= 10001 && cfg.FallbackPath is not null)
            urls.Add(FormatUrl(cfg.FallbackPath));
        var modern = FormatUrl("");
        if (!urls.Contains(modern)) urls.Add(modern);
        if (shiny)
        {
            var nonShinyModern = $"{PokeApiSpritesBase}/pokemon/{speciesId}.png";
            if (!urls.Contains(nonShinyModern)) urls.Add(nonShinyModern);
        }
        return urls;
    }

    private async Task<byte[]?> GetOrFetchAsync(string cacheSubPath, IEnumerable<string> urls, CancellationToken ct)
    {
        var fullPath = Path.Combine(_cacheDir, cacheSubPath);
        if (File.Exists(fullPath))
            return await File.ReadAllBytesAsync(fullPath, ct);

        var gate = _locks.GetOrAdd(fullPath, _ => new SemaphoreSlim(1, 1));
        await gate.WaitAsync(ct);
        try
        {
            if (File.Exists(fullPath))
                return await File.ReadAllBytesAsync(fullPath, ct);

            foreach (var url in urls)
            {
                try
                {
                    using var resp = await _http.GetAsync(url, ct);
                    if (!resp.IsSuccessStatusCode) continue;
                    var bytes = await resp.Content.ReadAsByteArrayAsync(ct);
                    if (bytes.Length == 0) continue;

                    Directory.CreateDirectory(Path.GetDirectoryName(fullPath)!);
                    var tmp = fullPath + ".tmp";
                    await File.WriteAllBytesAsync(tmp, bytes, ct);
                    File.Move(tmp, fullPath, overwrite: true);
                    return bytes;
                }
                catch
                {
                    // Offline or transient network error; try next candidate
                }
            }
            return null;
        }
        finally
        {
            gate.Release();
        }
    }
}
