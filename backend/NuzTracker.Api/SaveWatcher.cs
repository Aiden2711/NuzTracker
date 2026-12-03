using System.Collections.Concurrent;
using System.Text.Json;
using System.Threading.Channels;

namespace NuzTracker.Api;

public sealed class SaveWatcher : IDisposable
{
    private readonly RunStore _store;
    private readonly GameData _gameData;
    private readonly LockstepDataService? _lockstep;
    private readonly ConcurrentDictionary<string, WatchSession> _sessions = new();
    private readonly ConcurrentDictionary<string, List<Channel<string>>> _subscribers = new();
    private static readonly JsonSerializerOptions JsonOptions = new(JsonSerializerDefaults.Web);

    public SaveWatcher(RunStore store, GameData gameData, LockstepDataService? lockstep = null)
    {
        _store = store;
        _gameData = gameData;
        _lockstep = lockstep;
    }

    public void RestoreActiveWatchers()
    {
        foreach (var run in _store.List())
        {
            if (!string.IsNullOrWhiteSpace(run.WatchedSavePath))
                StartWatching(run.Id, run.WatchedSavePath);
        }
    }

    public bool StartWatching(string runId, string? path)
    {
        StopWatching(runId);
        if (string.IsNullOrWhiteSpace(path)) return true;

        var isDir = Directory.Exists(path);
        var isFile = File.Exists(path);
        if (!isDir && !isFile) return false;

        var dir = isDir ? path : Path.GetDirectoryName(path)!;
        var filter = isDir ? "*.*" : Path.GetFileName(path);

        var watcher = new FileSystemWatcher(dir, filter)
        {
            NotifyFilter = NotifyFilters.LastWrite | NotifyFilters.Size | NotifyFilters.FileName,
            IncludeSubdirectories = false,
            EnableRaisingEvents = true
        };

        var session = new WatchSession(watcher, path);
        _sessions[runId] = session;

        FileSystemEventHandler handler = (_, e) => ScheduleSync(runId, e.FullPath, session);
        watcher.Changed += handler;
        watcher.Created += handler;
        watcher.Renamed += (_, e) => ScheduleSync(runId, e.FullPath, session);

        return true;
    }

    public void StopWatching(string runId)
    {
        if (_sessions.TryRemove(runId, out var session))
            session.Dispose();
    }

    public ChannelReader<string> Subscribe(string runId)
    {
        var channel = Channel.CreateUnbounded<string>();
        var list = _subscribers.GetOrAdd(runId, _ => []);
        lock (list) list.Add(channel);
        return channel.Reader;
    }

    public void Unsubscribe(string runId, ChannelReader<string> reader)
    {
        if (!_subscribers.TryGetValue(runId, out var list)) return;
        lock (list) list.RemoveAll(c => c.Reader == reader);
    }

    public void Broadcast(string runId, object payload)
    {
        if (!_subscribers.TryGetValue(runId, out var list)) return;
        var json = JsonSerializer.Serialize(payload, JsonOptions);
        lock (list)
        {
            foreach (var ch in list)
                ch.Writer.TryWrite(json);
        }
    }

    private void ScheduleSync(string runId, string filePath, WatchSession session)
    {
        // Ignore non-save temp files when watching a directory
        var ext = Path.GetExtension(filePath);
        var name = Path.GetFileName(filePath);
        if (!string.Equals(name, "main", StringComparison.OrdinalIgnoreCase) &&
            !ext.Equals(".sav", StringComparison.OrdinalIgnoreCase) &&
            !ext.Equals(".srm", StringComparison.OrdinalIgnoreCase) &&
            !ext.Equals(".dsv", StringComparison.OrdinalIgnoreCase) &&
            !ext.Equals(".bin", StringComparison.OrdinalIgnoreCase))
            return;

        lock (session.TimerLock)
        {
            session.DebounceTimer?.Dispose();
            session.DebounceTimer = new Timer(_ => _ = ProcessChangeAsync(runId, filePath), null, 300, Timeout.Infinite);
        }
    }

    private async Task ProcessChangeAsync(string runId, string filePath)
    {
        byte[]? bytes = null;
        for (var attempt = 0; attempt < 5; attempt++)
        {
            try
            {
                bytes = await File.ReadAllBytesAsync(filePath);
                break;
            }
            catch (IOException)
            {
                await Task.Delay(100);
            }
        }
        if (bytes is null || bytes.Length == 0) return;

        try
        {
            var run = _store.Get(runId);
            if (run is null) return;

            var parsed = SaveParser.Parse(bytes, Path.GetFileName(filePath));
            if (parsed.FileHash == run.LastSaveHash) return;

            var pack = _gameData.GetPack(!string.IsNullOrWhiteSpace(run.PackId) ? run.PackId : parsed.GameVersion);
            var events = SaveDiffEngine.ApplySnapshot(run, parsed, pack, _lockstep);
            _store.Save(run);
            Broadcast(runId, new { type = "sync", run, events });
        }
        catch (Exception ex)
        {
            Broadcast(runId, new { type = "error", message = ex.Message });
        }
    }

    public void Dispose()
    {
        foreach (var s in _sessions.Values) s.Dispose();
        _sessions.Clear();
    }

    private sealed class WatchSession(FileSystemWatcher watcher, string path) : IDisposable
    {
        public FileSystemWatcher Watcher { get; } = watcher;
        public string Path { get; } = path;
        public Lock TimerLock { get; } = new();
        public Timer? DebounceTimer { get; set; }

        public void Dispose()
        {
            lock (TimerLock) DebounceTimer?.Dispose();
            Watcher.Dispose();
        }
    }
}
