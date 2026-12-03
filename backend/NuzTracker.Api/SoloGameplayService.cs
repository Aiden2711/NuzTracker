using System.Security.Cryptography;

namespace NuzTracker.Api;

public static class SoloGameplayService
{
    private static readonly Dictionary<int, (string Primary, string Secondary)> FusionTypeSwaps = new()
    {
        [81] = ("steel", "electric"),
        [82] = ("steel", "electric"),
        [442] = ("dark", "ghost"),
        [462] = ("steel", "electric"),
        [597] = ("steel", "grass"),
        [598] = ("steel", "grass"),
        [708] = ("grass", "ghost"),
        [709] = ("grass", "ghost"),
        [769] = ("ground", "ghost"),
        [770] = ("ground", "ghost")
    };

    public static string GeneratePairCode()
    {
        const string alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
        return string.Create(8, alphabet, (span, chars) =>
        {
            for (var i = 0; i < span.Length; i++)
                span[i] = chars[RandomNumberGenerator.GetInt32(chars.Length)];
        });
    }

    public static string GenerateOverlayKey() =>
        Convert.ToHexString(RandomNumberGenerator.GetBytes(12)).ToLowerInvariant();

    public static string[] ComputeFusionTypes(LsPokemon head, LsPokemon body)
    {
        (string Primary, string? Secondary) EffectiveOrder(LsPokemon mon)
        {
            if (FusionTypeSwaps.TryGetValue(mon.Id, out var swap))
                return (swap.Primary, swap.Secondary);
            var primary = mon.Types.Count > 0 ? mon.Types[0] : "normal";
            var secondary = mon.Types.Count > 1 ? mon.Types[1] : null;
            return (primary, secondary);
        }

        string? DominantFlying(LsPokemon mon) =>
            mon.Types.Contains("normal", StringComparer.OrdinalIgnoreCase) &&
            mon.Types.Contains("flying", StringComparer.OrdinalIgnoreCase)
                ? "flying"
                : null;

        var headOrder = EffectiveOrder(head);
        var bodyOrder = EffectiveOrder(body);
        var headDominant = DominantFlying(head);
        var bodyDominant = DominantFlying(body);

        var headType = headDominant ?? headOrder.Primary;
        if (bodyDominant is not null && string.Equals(bodyDominant, headType, StringComparison.OrdinalIgnoreCase))
            return [CapitalizeType(headType), CapitalizeType(bodyOrder.Primary)];
        if (bodyDominant is not null)
            return [CapitalizeType(headType), CapitalizeType(bodyDominant)];

        var desiredBody = bodyOrder.Secondary ?? bodyOrder.Primary;
        var secondType = string.Equals(desiredBody, headType, StringComparison.OrdinalIgnoreCase)
            ? bodyOrder.Primary
            : desiredBody;
        return [CapitalizeType(headType), CapitalizeType(secondType)];
    }

    public static string CapitalizeType(string type) =>
        string.IsNullOrWhiteSpace(type) ? "Normal" : char.ToUpperInvariant(type[0]) + type[1..].ToLowerInvariant();

    public static void SeedEncountersFromLockstep(Run run, LockstepDataService data, string packId)
    {
        if (run.Encounters.Count > 0) return;
        var routes = data.GetRoutes(packId);
        foreach (var r in routes)
        {
            run.Encounters.Add(new RouteEncounter
            {
                LocationId = r.Id,
                LocationName = r.Names.GetValueOrDefault("en") ?? r.Names.Values.FirstOrDefault() ?? $"Location {r.Id}",
                RouteType = r.Type,
                IsPostgame = r.Postgame,
                Region = r.Region,
                Status = "Pending"
            });
        }
    }

    public static object BuildOverlayPayload(Run run, LockstepDataService data)
    {
        var packId = data.ResolvePackId(run.GameVersion, run.PackId);
        var game = data.GetGameInfo(packId);
        var caps = data.GetLevelCaps(packId);
        if (!run.Ruleset.IncludeKanto)
            caps = caps.Where(c => !string.Equals(c.Region, "kanto", StringComparison.OrdinalIgnoreCase)).ToList();

        var defeatedCapIds = run.DefeatedBosses
            .Where(b => b.LevelCapId.HasValue)
            .Select(b => b.LevelCapId!.Value)
            .ToHashSet();

        var gymCaps = caps.Where(c => c.Badge is not null).ToList();
        var badges = gymCaps.Select((c, idx) => new
        {
            id = c.Id,
            name = c.Badge?.GetValueOrDefault("en") ?? c.Names.GetValueOrDefault("en") ?? $"Badge {idx + 1}",
            names = c.Badge ?? c.Names,
            sprite = c.Sprite,
            earned = defeatedCapIds.Contains(c.Id) || (defeatedCapIds.Count == 0 && idx < run.BadgesCount)
        }).ToList();

        object MapMon(TrackedPokemon p) => new
        {
            id = p.Id,
            speciesId = p.SpeciesId,
            speciesName = p.SpeciesName,
            nickname = p.Nickname,
            level = p.Level,
            currentHp = p.CurrentHp,
            maxHp = p.MaxHp,
            types = p.Types,
            isShiny = p.IsShiny,
            fusionBodySpeciesId = p.FusionBodySpeciesId,
            fusionBodySpeciesName = p.FusionBodySpeciesName,
            ball = p.Ball,
            deathCause = p.Status == "Dead" ? p.DeathCause : null
        };

        var team = run.Pokemon.Where(p => p.Status == "Party").Select(MapMon).ToList();
        var deadLookup = run.Pokemon.Where(p => p.Status == "Dead").ToDictionary(p => p.Id);
        var orderedDead = new List<TrackedPokemon>();
        foreach (var id in run.DeadOrder)
        {
            if (deadLookup.Remove(id, out var d)) orderedDead.Add(d);
        }
        orderedDead.AddRange(deadLookup.Values.OrderByDescending(d => d.DiedAt ?? DateTimeOffset.MinValue));
        var graveyard = orderedDead.Select(MapMon).ToList();

        var caught = run.Encounters.Count(e => e.Status is "Caught" or "Shiny" or "Gift" or "Static");
        var missed = run.Encounters.Count(e => e.Status is "Missed" or "Fled" or "Killed");
        var dead = run.Pokemon.Count(p => p.Status == "Dead");
        var living = run.Pokemon.Count(p => p.Status is "Party" or "Boxed");

        return new
        {
            name = run.Name,
            gameTitle = run.GameTitle,
            packId,
            spriteSet = game?.SpriteSet ?? "modern",
            generation = run.Generation,
            outcome = run.Outcome,
            badgesCount = run.BadgesCount,
            badges,
            attempt = run.Overlay.Attempt,
            best = run.Overlay.Best,
            team,
            graveyard,
            counters = new
            {
                caught,
                missed,
                dead,
                living,
                maxLives = run.Ruleset.MaxLives,
                remainingLives = run.Ruleset.MaxLives is int max ? Math.Max(0, max - dead) : (int?)null
            },
            updatedAt = run.UpdatedAt
        };
    }
}
