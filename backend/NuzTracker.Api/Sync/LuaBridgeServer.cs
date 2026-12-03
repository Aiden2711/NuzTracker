using System.Collections.Concurrent;
using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;

namespace NuzTracker.Api.Sync;

public sealed partial class LuaBridgeServer : IDisposable
{
    public const int DefaultBridgePort = 55356;
    public const int BridgeChunk = 0x10000;
    private const int ReadTimeoutMs = 5000;
    private const int SilentMs = 15_000;
    private const int HelloLineMax = 256;
    private const int HelloDeadlineMs = 10_000;
    private const int MaxConnections = 32;
    private const int FailuresMax = 10;
    private static readonly TimeSpan FailureWindow = TimeSpan.FromMinutes(10);
    private static readonly TimeSpan IdleTimeout = TimeSpan.FromMinutes(10);

    private readonly ConcurrentDictionary<string, BridgeConnection> _byCode = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<string, (int Count, DateTimeOffset Since)> _failures = new(StringComparer.Ordinal);
    private readonly ConcurrentDictionary<TcpClient, byte> _activeClients = new();
    private TcpListener? _listener;
    private CancellationTokenSource? _cts;
    private Task? _acceptLoop;

    public int ActualPort { get; private set; }

    public bool Start(int port, Func<string, bool> isKnownCode)
    {
        if (_listener is not null) return true;
        try
        {
            var listener = new TcpListener(IPAddress.Any, port);
            listener.Start();
            _listener = listener;
            ActualPort = ((IPEndPoint)listener.LocalEndpoint).Port;
            _cts = new CancellationTokenSource();
            _acceptLoop = Task.Run(() => AcceptLoopAsync(listener, isKnownCode, _cts.Token));
            return true;
        }
        catch (SocketException ex)
        {
            Console.WriteLine($"[NuzTracker] Auto-tracking bridge disabled on port {port}: {ex.Message}");
            return false;
        }
    }

    public BridgeConnection? GetConnection(string? pairCode)
    {
        if (string.IsNullOrWhiteSpace(pairCode)) return null;
        return _byCode.TryGetValue(pairCode, out var conn) && conn.IsAlive ? conn : null;
    }

    private bool IsRefused(string remoteIp)
    {
        if (!_failures.TryGetValue(remoteIp, out var entry)) return false;
        if (DateTimeOffset.UtcNow - entry.Since > FailureWindow)
        {
            _failures.TryRemove(remoteIp, out _);
            return false;
        }
        return entry.Count >= FailuresMax;
    }

    private void NoteFailure(string remoteIp)
    {
        _failures.AddOrUpdate(
            remoteIp,
            _ => (1, DateTimeOffset.UtcNow),
            (_, existing) => DateTimeOffset.UtcNow - existing.Since > FailureWindow
                ? (1, DateTimeOffset.UtcNow)
                : (existing.Count + 1, existing.Since));
    }

    private async Task AcceptLoopAsync(TcpListener listener, Func<string, bool> isKnownCode, CancellationToken ct)
    {
        while (!ct.IsCancellationRequested)
        {
            TcpClient client;
            try
            {
                client = await listener.AcceptTcpClientAsync(ct);
            }
            catch
            {
                break;
            }

            var remoteIp = (client.Client.RemoteEndPoint as IPEndPoint)?.Address.ToString() ?? "";
            if (_activeClients.Count >= MaxConnections || IsRefused(remoteIp))
            {
                client.Dispose();
                continue;
            }

            _activeClients[client] = 0;
            _ = Task.Run(() => HandleClientAsync(client, remoteIp, isKnownCode, ct), ct);
        }
    }

    private async Task HandleClientAsync(TcpClient client, string remoteIp, Func<string, bool> isKnownCode, CancellationToken appCt)
    {
        client.NoDelay = true;
        using var conn = new BridgeConnection(client);
        string? boundCode = null;

        try
        {
            using var stream = client.GetStream();
            var readBuf = new byte[8192];
            var sb = new StringBuilder();
            var lastActivity = DateTimeOffset.UtcNow;

            using var helloCts = CancellationTokenSource.CreateLinkedTokenSource(appCt);
            helloCts.CancelAfter(HelloDeadlineMs);

            while (!appCt.IsCancellationRequested)
            {
                var timeoutToken = boundCode is null ? helloCts.Token : appCt;
                using var idleCts = CancellationTokenSource.CreateLinkedTokenSource(timeoutToken);
                idleCts.CancelAfter(IdleTimeout);

                int n;
                try
                {
                    n = await stream.ReadAsync(readBuf, idleCts.Token);
                }
                catch
                {
                    break;
                }
                if (n <= 0) break;

                lastActivity = DateTimeOffset.UtcNow;
                sb.Append(Encoding.UTF8.GetString(readBuf, 0, n));

                var maxLen = boundCode is null ? HelloLineMax : 4 * BridgeChunk;
                if (sb.Length > maxLen) break;

                var text = sb.ToString();
                int nl;
                while ((nl = text.IndexOf('\n')) >= 0)
                {
                    var rawLine = text[..nl].TrimEnd('\r');
                    text = text[(nl + 1)..];
                    var line = StripBizHawkLengthPrefix(rawLine);

                    if (boundCode is null)
                    {
                        var parts = line.Trim().Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
                        if (parts.Length < 2 || parts[0] != "HELLO" || !isKnownCode(parts[1]))
                        {
                            NoteFailure(remoteIp);
                            await conn.SendAsync("NO");
                            return;
                        }

                        boundCode = parts[1];
                        conn.Emulator = parts.Length >= 3 ? parts[2] : "";
                        if (_byCode.TryGetValue(boundCode, out var prev) && prev != conn)
                            prev.Close();
                        _byCode[boundCode] = conn;
                        await conn.SendAsync("OK");
                        continue;
                    }

                    conn.HandleLine(line);
                }

                sb.Clear();
                sb.Append(text);
                if (boundCode is not null && DateTimeOffset.UtcNow - lastActivity > IdleTimeout)
                    break;
            }
        }
        finally
        {
            _activeClients.TryRemove(client, out _);
            if (boundCode is not null && _byCode.TryGetValue(boundCode, out var current) && current == conn)
                _byCode.TryRemove(boundCode, out _);
            conn.Close();
        }
    }

    private static string StripBizHawkLengthPrefix(string line) =>
        BizHawkPrefixRegex().Replace(line, "", 1);

    [GeneratedRegex(@"^\d+ (?=[A-Z])")]
    private static partial Regex BizHawkPrefixRegex();

    public void Dispose()
    {
        _cts?.Cancel();
        try { _listener?.Stop(); } catch { }
        foreach (var client in _activeClients.Keys)
        {
            try { client.Dispose(); } catch { }
        }
        _byCode.Clear();
        _cts?.Dispose();
    }

    public sealed class BridgeConnection : IDisposable
    {
        private readonly TcpClient _client;
        private readonly SemaphoreSlim _sendLock = new(1, 1);
        private readonly object _queueLock = new();
        private readonly List<PendingRead> _queue = [];
        private PendingRead? _inFlight;
        private DateTimeOffset _lastSeen = DateTimeOffset.UtcNow;
        private bool _closed;

        public string Emulator { get; set; } = "";
        public bool IsAlive => !_closed && _client.Connected && (DateTimeOffset.UtcNow - _lastSeen).TotalMilliseconds < SilentMs;

        public BridgeConnection(TcpClient client)
        {
            _client = client;
        }

        public async Task SendAsync(string message)
        {
            if (_closed) return;
            var framed = $"{Encoding.UTF8.GetByteCount(message)} {message}";
            var bytes = Encoding.UTF8.GetBytes(framed);
            await _sendLock.WaitAsync();
            try
            {
                if (_closed) return;
                await _client.GetStream().WriteAsync(bytes);
            }
            catch
            {
                Close();
            }
            finally
            {
                _sendLock.Release();
            }
        }

        public async Task<byte[]?> ReadAsync(uint address, int length, CancellationToken ct = default)
        {
            var outBuf = new byte[length];
            var done = 0;
            while (done < length && !ct.IsCancellationRequested)
            {
                var size = Math.Min(BridgeChunk, length - done);
                var part = await ReadChunkAsync((uint)(address + done), size, ct);
                if (part is null) return null;
                part.CopyTo(outBuf, done);
                done += part.Length;
            }
            return done == length ? outBuf : null;
        }

        private async Task<byte[]?> ReadChunkAsync(uint address, int length, CancellationToken ct)
        {
            var pending = new PendingRead(address, length);
            lock (_queueLock)
            {
                if (_closed) return null;
                _queue.Add(pending);
            }

            using var timerCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
            timerCts.CancelAfter(ReadTimeoutMs);
            await using var reg = timerCts.Token.Register(() => Settle(pending, null));
            return await pending.Tcs.Task;
        }

        public void HandleLine(string line)
        {
            _lastSeen = DateTimeOffset.UtcNow;
            var parts = line.Trim().Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
            if (parts.Length == 0) return;

            var cmd = parts[0];
            if (cmd == "NEXT")
            {
                PendingRead? next;
                lock (_queueLock)
                {
                    next = _inFlight ?? (_queue.Count > 0 ? _queue[0] : null);
                    _inFlight = next;
                }
                _ = next is null ? SendAsync("IDLE") : SendAsync($"READ {next.Address:x} {next.Length}");
            }
            else if ((cmd == "DATA" || cmd == "FAIL"))
            {
                PendingRead? current;
                lock (_queueLock) current = _inFlight;
                if (current is null) return;
                if (parts.Length < 2 || !uint.TryParse(parts[1], System.Globalization.NumberStyles.HexNumber, null, out var addr) || addr != current.Address)
                    return;

                if (cmd == "FAIL")
                {
                    Settle(current, null);
                    return;
                }

                var hex = parts.Length >= 3 ? parts[2] : "";
                if (hex.Length != current.Length * 2)
                {
                    Settle(current, null);
                    return;
                }

                try
                {
                    var bytes = Convert.FromHexString(hex);
                    Settle(current, bytes);
                }
                catch
                {
                    Settle(current, null);
                }
            }
        }

        private void Settle(PendingRead pending, byte[]? result)
        {
            lock (_queueLock)
            {
                _queue.Remove(pending);
                if (_inFlight == pending) _inFlight = null;
            }
            pending.Tcs.TrySetResult(result);
        }

        public void Close()
        {
            List<PendingRead> toFail;
            lock (_queueLock)
            {
                if (_closed) return;
                _closed = true;
                toFail = [.. _queue];
                if (_inFlight is not null && !toFail.Contains(_inFlight))
                    toFail.Add(_inFlight);
                _queue.Clear();
                _inFlight = null;
            }
            foreach (var p in toFail)
                p.Tcs.TrySetResult(null);
            try { _client.Close(); } catch { }
            try { _client.Dispose(); } catch { }
        }

        public void Dispose() => Close();

        private sealed class PendingRead(uint address, int length)
        {
            public uint Address { get; } = address;
            public int Length { get; } = length;
            public TaskCompletionSource<byte[]?> Tcs { get; } = new(TaskCreationOptions.RunContinuationsAsynchronously);
        }
    }
}

public sealed class BridgeClient(LuaBridgeServer server, string? pairCode) : IMemoryClient
{
    public Task<string?> StatusAsync(CancellationToken ct = default)
    {
        var conn = server.GetConnection(pairCode);
        return Task.FromResult<string?>(conn is null ? null : $"PLAYING {conn.Emulator}");
    }

    public Task<byte[]?> ReadAsync(uint address, int length, CancellationToken ct = default)
    {
        var conn = server.GetConnection(pairCode);
        return conn is null ? Task.FromResult<byte[]?>(null) : conn.ReadAsync(address, length, ct);
    }

    public void Close() { }
}
