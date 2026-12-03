using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Microsoft.AspNetCore.Hosting.Server;
using Microsoft.AspNetCore.Hosting.Server.Features;
using Microsoft.Extensions.DependencyInjection;
using NuzTracker.Api;

namespace NuzTracker.Tests;

public sealed class SoloFeaturesApiTests : IAsyncLifetime
{
    private readonly string _tempDir = Path.Combine(Path.GetTempPath(), $"nuztracker-api-test-{Guid.NewGuid():N}");
    private Microsoft.AspNetCore.Builder.WebApplication? _app;
    private HttpClient _client = null!;

    public async Task InitializeAsync()
    {
        Directory.CreateDirectory(_tempDir);
        var dbPath = Path.Combine(_tempDir, "test.db");
        var customGamesDir = Path.Combine(_tempDir, "custom-games");
        var spriteCacheDir = Path.Combine(_tempDir, "sprites");

        var store = new RunStore(dbPath);
        var lockstep = new LockstepDataService(customGamesDir: customGamesDir);
        var sprites = new SpriteCacheService(cacheDir: spriteCacheDir);

        _app = Program.BuildApp([], store, lockstep, sprites, "http://127.0.0.1:0", enableSync: false);
        await _app.StartAsync();

        var address = _app.Services.GetRequiredService<IServer>().Features.Get<IServerAddressesFeature>()!.Addresses.First();
        _client = new HttpClient { BaseAddress = new Uri(address) };
    }

    public async Task DisposeAsync()
    {
        _client.Dispose();
        if (_app is not null)
            await _app.DisposeAsync();
        try
        {
            if (Directory.Exists(_tempDir))
                Directory.Delete(_tempDir, recursive: true);
        }
        catch { }
    }

    [Fact]
    public async Task PacksAndReferenceEndpoints_ReturnBuiltInPacksAndBundle()
    {
        var packs = await _client.GetFromJsonAsync<List<LsGamePackSummary>>("/api/packs");
        Assert.NotNull(packs);
        Assert.True(packs!.Count >= 49);

        var bundle = await _client.GetFromJsonAsync<JsonElement>("/api/reference/bundle?packId=emerald&lang=en");
        Assert.Equal("emerald", bundle.GetProperty("game").GetProperty("id").GetString());
        Assert.True(bundle.GetProperty("routes").GetArrayLength() > 10);
        Assert.True(bundle.GetProperty("levelCaps").GetArrayLength() >= 8);
    }

    [Fact]
    public async Task Strategy_IndexesLearnableMovesAndPreservesBossNotesDuringSyncWrites()
    {
        var store = _app!.Services.GetRequiredService<RunStore>();
        var run = store.Save(new Run
        {
            GameVersion = "E",
            PackId = "emerald",
            Generation = 3,
            Pokemon = [new TrackedPokemon { Id = "pikachu", SpeciesId = 25, Status = "Party", Types = ["Electric"] }]
        });

        var moves = await _client.GetFromJsonAsync<List<DamageMoveOption>>($"/api/runs/{run.Id}/damage-moves?pokemonId=pikachu");
        Assert.Contains(moves!, move => move is { Name: "Thunderbolt", Type: "electric", Category: "special", Power: 95 });

        var compatibility = await _client.GetFromJsonAsync<JsonElement>(
            $"/api/reference/tm-compat?packId=emerald&tutorPackId=platinum&move=thunder-punch&runId={run.Id}");
        var learner = Assert.Single(compatibility.GetProperty("learners").EnumerateArray());
        Assert.Equal("pikachu", learner.GetProperty("pokemonId").GetString());
        Assert.Equal("tutor", Assert.Single(learner.GetProperty("methods").EnumerateArray()).GetString());

        var response = await _client.PutAsJsonAsync($"/api/runs/{run.Id}/boss-notes/roxanne", new { notes = "Lead with Mudkip." });
        response.EnsureSuccessStatusCode();
        store.Save(run);

        var reloaded = await _client.GetFromJsonAsync<Run>($"/api/runs/{run.Id}");
        Assert.Equal("Lead with Mudkip.", Assert.Single(reloaded!.BossNotes).Value);
        Assert.Equal("roxanne", Assert.Single(reloaded.BossNotes).Key);

        var coverageResponse = await _client.PostAsJsonAsync($"/api/runs/{run.Id}/type-coverage", new { pokemonIds = Array.Empty<string>() });
        coverageResponse.EnsureSuccessStatusCode();
        var coverage = await coverageResponse.Content.ReadFromJsonAsync<TypeCoverageResult>();
        Assert.All(coverage!.Defensive, row =>
        {
            Assert.Empty(row.Members);
            Assert.Equal(0, row.Neutral);
        });
    }

    [Fact]
    public async Task SoloGameplay_CatchFusionEvolveOutcomeAndOverlay_WorkEndToEnd()
    {
        // 1. Create Infinite Fusion run
        var createResp = await _client.PostAsJsonAsync("/api/runs", new
        {
            name = "IF Classic Run",
            gameVersion = "B2",
            packId = "infinite-fusion-classic",
            overlay = new { attempt = 3, best = 7 }
        });
        createResp.EnsureSuccessStatusCode();
        var run = await createResp.Content.ReadFromJsonAsync<Run>();
        Assert.NotNull(run);
        Assert.NotEmpty(run!.Encounters);
        var runId = run.Id;

        var route1 = run.Encounters[0].LocationId;
        var route2 = run.Encounters[1].LocationId;

        // 2. Record two catches (Magnemite 81 + Pidgey 16 -> Steel / Flying fusion!)
        var c1 = await _client.PostAsJsonAsync($"/api/runs/{runId}/encounters/{route1}/catch", new
        {
            speciesId = 81,
            nickname = "Maggy",
            level = 10,
            addToParty = true
        });
        c1.EnsureSuccessStatusCode();

        var c2 = await _client.PostAsJsonAsync($"/api/runs/{runId}/encounters/{route2}/catch", new
        {
            speciesId = 16,
            nickname = "Birdy",
            level = 9,
            addToParty = true
        });
        c2.EnsureSuccessStatusCode();
        run = await c2.Content.ReadFromJsonAsync<Run>();
        var headMon = run!.Pokemon.First(p => p.SpeciesId == 81);
        var bodyMon = run.Pokemon.First(p => p.SpeciesId == 16);

        // 3. Fuse Magnemite + Pidgey (verifies TYPE_ORDER_SWAPS -> Steel + DOMINANT_FLYING -> Flying!)
        var fuseResp = await _client.PostAsJsonAsync($"/api/runs/{runId}/pokemon/fuse", new
        {
            headPokemonId = headMon.Id,
            bodyPokemonId = bodyMon.Id,
            consumeBody = true
        });
        fuseResp.EnsureSuccessStatusCode();
        run = await fuseResp.Content.ReadFromJsonAsync<Run>();
        var fused = run!.Pokemon.First(p => p.Id == headMon.Id);
        Assert.Equal(16, fused.FusionBodySpeciesId);
        Assert.Equal(["Steel", "Flying"], fused.Types);

        // 4. Swap fusion -> Flying / Electric!
        var swapResp = await _client.PostAsJsonAsync($"/api/runs/{runId}/pokemon/{headMon.Id}/swap-fusion", new { });
        swapResp.EnsureSuccessStatusCode();
        run = await swapResp.Content.ReadFromJsonAsync<Run>();
        var swapped = run!.Pokemon.First(p => p.Id == headMon.Id);
        Assert.Equal(16, swapped.SpeciesId);
        Assert.Equal(81, swapped.FusionBodySpeciesId);
        Assert.Equal(["Flying", "Electric"], swapped.Types);

        // 5. Split fusion back to box
        var splitResp = await _client.PostAsJsonAsync($"/api/runs/{runId}/pokemon/{headMon.Id}/split-fusion", new { spawnBodyToBox = true });
        splitResp.EnsureSuccessStatusCode();
        run = await splitResp.Content.ReadFromJsonAsync<Run>();
        Assert.Null(run!.Pokemon.First(p => p.Id == headMon.Id).FusionBodySpeciesId);

        // 6. Toggle boss defeated + outcome Won + check Stats
        var caps = (await _client.GetFromJsonAsync<JsonElement>($"/api/reference/bundle?packId=infinite-fusion-classic"))
            .GetProperty("levelCaps");
        var firstCapId = caps[0].GetProperty("id").GetInt32();
        var bossResp = await _client.PostAsJsonAsync($"/api/runs/{runId}/bosses/ls-{firstCapId}/toggle-defeated", new { });
        bossResp.EnsureSuccessStatusCode();

        var outResp = await _client.PutAsJsonAsync($"/api/runs/{runId}/outcome", new { outcome = "Won" });
        outResp.EnsureSuccessStatusCode();

        var stats = await _client.GetFromJsonAsync<RunStatsResponse>($"/api/runs/{runId}/stats");
        Assert.Equal("Won", stats!.Outcome);
        Assert.Single(stats.HallOfFame);

        // 7. Configure sensitive sync fields + watch path, then verify Overlay endpoint sanitizes them
        var syncCfgResp = await _client.PutAsJsonAsync($"/api/runs/{runId}/sync/config", new
        {
            enabled = true,
            mode = "lua",
            host = "192.168.1.50",
            port = 55356
        });
        syncCfgResp.EnsureSuccessStatusCode();

        var scriptResp = await _client.GetAsync($"/api/runs/{runId}/sync/script/mgba");
        scriptResp.EnsureSuccessStatusCode();
        var luaText = await scriptResp.Content.ReadAsStringAsync();
        Assert.Contains("192.168.1.50", luaText);
        Assert.DoesNotContain("PASTE-CODE", luaText);

        var keyResp = await _client.PostAsJsonAsync($"/api/runs/{runId}/overlay/key", new { });
        keyResp.EnsureSuccessStatusCode();
        var overlayKey = (await keyResp.Content.ReadFromJsonAsync<JsonElement>()).GetProperty("overlayKey").GetString()!;

        var overlayRaw = await _client.GetStringAsync($"/api/overlay/{overlayKey}");
        Assert.Contains("IF Classic Run", overlayRaw);
        Assert.DoesNotContain("pairCode", overlayRaw, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("watchedSavePath", overlayRaw, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("192.168.1.50", overlayRaw);
    }

    [Fact]
    public async Task PresetsAndBackupImportExport_RoundTripCleanly()
    {
        var presetResp = await _client.PostAsJsonAsync("/api/rule-presets", new
        {
            name = "Hardcore+",
            ruleset = new Ruleset { Mode = "Hardcore", LevelCaps = true, BlindFlight = true },
            houseRulesMarkdown = "- Set mode\n- No items in battle"
        });
        presetResp.EnsureSuccessStatusCode();
        var createdPreset = await presetResp.Content.ReadFromJsonAsync<RulePreset>();
        Assert.NotNull(createdPreset);

        var presets = await _client.GetFromJsonAsync<List<RulePreset>>("/api/rule-presets");
        Assert.Contains(presets!, p => p.Name == "Hardcore+");

        var backup = await _client.GetFromJsonAsync<JsonElement>("/api/backup/export");
        Assert.Equal(1, backup.GetProperty("version").GetInt32());

        var importResp = await _client.PostAsJsonAsync("/api/backup/import", new
        {
            runs = new[] { new Run { Name = "Restored Run", GameVersion = "E", PackId = "emerald" } },
            presets = Array.Empty<RulePreset>()
        });
        importResp.EnsureSuccessStatusCode();
        var importResult = await importResp.Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal(1, importResult.GetProperty("importedRuns").GetInt32());

        var delResp = await _client.DeleteAsync($"/api/rule-presets/{createdPreset!.Id}");
        Assert.Equal(HttpStatusCode.NoContent, delResp.StatusCode);
    }
}
