using System.Text.Json;
using Microsoft.Data.Sqlite;

namespace NuzTracker.Api;

// shortcut: JSON document in SQLite; normalize tables if cross-run SQL queries are needed.
public sealed class RunStore
{
    private readonly string _connectionString;
    private readonly Lock _lock = new();
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public string DbPath { get; }

    public RunStore(string dbPath = "nuztracker.db")
    {
        DbPath = dbPath;
        _connectionString = $"Data Source={dbPath}";
        using var conn = new SqliteConnection(_connectionString);
        conn.Open();
        using var cmd = conn.CreateCommand();
        cmd.CommandText = """
            CREATE TABLE IF NOT EXISTS runs (
                id TEXT PRIMARY KEY,
                data TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            CREATE TABLE IF NOT EXISTS rule_presets (
                id TEXT PRIMARY KEY,
                data TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );
            """;
        cmd.ExecuteNonQuery();
    }

    public List<Run> List()
    {
        lock (_lock)
        {
            using var conn = new SqliteConnection(_connectionString);
            conn.Open();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = "SELECT data FROM runs ORDER BY updated_at DESC;";
            using var reader = cmd.ExecuteReader();
            var list = new List<Run>();
            while (reader.Read())
            {
                var run = JsonSerializer.Deserialize<Run>(reader.GetString(0), JsonOptions);
                if (run is not null) list.Add(run);
            }
            return list;
        }
    }

    public Run? Get(string id)
    {
        lock (_lock)
        {
            using var conn = new SqliteConnection(_connectionString);
            conn.Open();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = "SELECT data FROM runs WHERE id = $id;";
            cmd.Parameters.AddWithValue("$id", id);
            var raw = cmd.ExecuteScalar() as string;
            return raw is null ? null : JsonSerializer.Deserialize<Run>(raw, JsonOptions);
        }
    }

    public Run? GetByOverlayKey(string overlayKey)
    {
        if (string.IsNullOrWhiteSpace(overlayKey)) return null;
        return List().FirstOrDefault(r => string.Equals(r.OverlayKey, overlayKey, StringComparison.Ordinal));
    }

    public Run? FindByPairCode(string pairCode)
    {
        if (string.IsNullOrWhiteSpace(pairCode)) return null;
        return List().FirstOrDefault(r =>
            r.SyncConfig.Enabled &&
            string.Equals(r.SyncConfig.Mode, "lua", StringComparison.OrdinalIgnoreCase) &&
            string.Equals(r.SyncConfig.PairCode, pairCode, StringComparison.OrdinalIgnoreCase));
    }

    public Run? SaveBossNotes(string runId, string bossId, string? notes)
    {
        lock (_lock)
        {
            var run = Get(runId);
            if (run is null) return null;
            if (string.IsNullOrWhiteSpace(notes))
                run.BossNotes.Remove(bossId);
            else
                run.BossNotes[bossId] = notes;
            return Save(run, replaceBossNotes: true);
        }
    }

    public Run Save(Run run, bool replaceBossNotes = false)
    {
        lock (_lock)
        {
            // Sync and other updates may be holding a snapshot from before a note was saved.
            if (!replaceBossNotes && Get(run.Id) is { } current)
                run.BossNotes = current.BossNotes;
            run.UpdatedAt = DateTimeOffset.UtcNow;
            var json = JsonSerializer.Serialize(run, JsonOptions);
            using var conn = new SqliteConnection(_connectionString);
            conn.Open();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                INSERT INTO runs (id, data, updated_at) VALUES ($id, $data, $updated)
                ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at;
                """;
            cmd.Parameters.AddWithValue("$id", run.Id);
            cmd.Parameters.AddWithValue("$data", json);
            cmd.Parameters.AddWithValue("$updated", run.UpdatedAt.ToString("O"));
            cmd.ExecuteNonQuery();
            return run;
        }
    }

    public bool Delete(string id)
    {
        lock (_lock)
        {
            using var conn = new SqliteConnection(_connectionString);
            conn.Open();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = "DELETE FROM runs WHERE id = $id;";
            cmd.Parameters.AddWithValue("$id", id);
            return cmd.ExecuteNonQuery() > 0;
        }
    }

    public List<RulePreset> ListPresets()
    {
        lock (_lock)
        {
            using var conn = new SqliteConnection(_connectionString);
            conn.Open();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = "SELECT data FROM rule_presets ORDER BY updated_at DESC;";
            using var reader = cmd.ExecuteReader();
            var list = new List<RulePreset>();
            while (reader.Read())
            {
                var preset = JsonSerializer.Deserialize<RulePreset>(reader.GetString(0), JsonOptions);
                if (preset is not null) list.Add(preset);
            }
            return list;
        }
    }

    public RulePreset SavePreset(RulePreset preset)
    {
        lock (_lock)
        {
            var json = JsonSerializer.Serialize(preset, JsonOptions);
            using var conn = new SqliteConnection(_connectionString);
            conn.Open();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = """
                INSERT INTO rule_presets (id, data, updated_at) VALUES ($id, $data, $updated)
                ON CONFLICT(id) DO UPDATE SET data = excluded.data, updated_at = excluded.updated_at;
                """;
            cmd.Parameters.AddWithValue("$id", preset.Id);
            cmd.Parameters.AddWithValue("$data", json);
            cmd.Parameters.AddWithValue("$updated", DateTimeOffset.UtcNow.ToString("O"));
            cmd.ExecuteNonQuery();
            return preset;
        }
    }

    public bool DeletePreset(string id)
    {
        lock (_lock)
        {
            using var conn = new SqliteConnection(_connectionString);
            conn.Open();
            using var cmd = conn.CreateCommand();
            cmd.CommandText = "DELETE FROM rule_presets WHERE id = $id;";
            cmd.Parameters.AddWithValue("$id", id);
            return cmd.ExecuteNonQuery() > 0;
        }
    }
}
