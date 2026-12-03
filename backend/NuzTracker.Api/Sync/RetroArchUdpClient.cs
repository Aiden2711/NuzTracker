using System.Net;
using System.Net.Sockets;
using System.Text;
using System.Text.RegularExpressions;

namespace NuzTracker.Api.Sync;

public interface IMemoryClient
{
    Task<string?> StatusAsync(CancellationToken ct = default);
    Task<byte[]?> ReadAsync(uint address, int length, CancellationToken ct = default);
    void Close();
}

public static partial class HostAllowlist
{
    public static bool IsHostShaped(string? host) =>
        !string.IsNullOrWhiteSpace(host) && host.Length <= 253 && HostShapeRegex().IsMatch(host);

    [GeneratedRegex("^[a-zA-Z0-9.:-]{1,253}$")]
    private static partial Regex HostShapeRegex();

    public static bool IsIpAllowed(string? ipText)
    {
        if (string.IsNullOrWhiteSpace(ipText)) return false;
        if (!IPAddress.TryParse(ipText, out var addr)) return false;
        if (addr.IsIPv4MappedToIPv6) addr = addr.MapToIPv4();

        if (addr.AddressFamily == AddressFamily.InterNetwork)
        {
            var b = addr.GetAddressBytes();
            return b[0] == 10 ||
                   b[0] == 127 ||
                   (b[0] == 172 && b[1] is >= 16 and <= 31) ||
                   (b[0] == 192 && b[1] == 168) ||
                   (b[0] == 100 && b[1] is >= 64 and <= 127); // Tailscale CGNAT 100.64.0.0/10
        }

        if (addr.AddressFamily == AddressFamily.InterNetworkV6)
        {
            if (IPAddress.IsLoopback(addr)) return true;
            var b = addr.GetAddressBytes();
            // Unique local fc00::/7 (includes fd00::/8 and Tailscale fd7a:115c:a1e0::/48)
            return (b[0] & 0xfe) == 0xfc;
        }

        return false;
    }
}

public sealed partial class RetroArchUdpClient : IMemoryClient
{
    public const int DefaultPort = 55355;
    private const int TimeoutMs = 800;
    private static readonly int[] ChunkSizes = [4096, 1024, 256];

    private readonly string _host;
    private readonly int _port;
    private readonly SemaphoreSlim _ioLock = new(1, 1);

    private UdpClient? _udp;
    private IPEndPoint? _target;
    private int _chunkIndex;
    private bool _ramMode;
    private string? _lastContent;

    public RetroArchUdpClient(string host, int port = DefaultPort)
    {
        _host = host;
        _port = port;
    }

    private async Task<IPEndPoint?> ResolveAsync(CancellationToken ct)
    {
        if (_target is not null) return _target;
        if (!HostAllowlist.IsHostShaped(_host)) return null;

        IPAddress[] candidates;
        if (IPAddress.TryParse(_host, out var parsed))
        {
            candidates = [parsed];
        }
        else
        {
            try
            {
                candidates = await Dns.GetHostAddressesAsync(_host, ct);
            }
            catch
            {
                return null;
            }
        }

        var allowed = candidates
            .Where(ip => HostAllowlist.IsIpAllowed(ip.ToString()))
            .Select(ip => ip.IsIPv4MappedToIPv6 ? ip.MapToIPv4() : ip)
            .OrderBy(ip => ip.AddressFamily == AddressFamily.InterNetwork ? 0 : 1)
            .FirstOrDefault();

        if (allowed is null) return null;
        _target = new IPEndPoint(allowed, _port);
        return _target;
    }

    private UdpClient EnsureSocket(IPEndPoint target)
    {
        if (_udp is not null) return _udp;
        _udp = new UdpClient(target.AddressFamily);
        return _udp;
    }

    public void Close()
    {
        try { _udp?.Close(); } catch { }
        try { _udp?.Dispose(); } catch { }
        _udp = null;
        _target = null;
    }

    public async Task<string?> CommandAsync(string text, string expectedPrefix, CancellationToken ct = default)
    {
        await _ioLock.WaitAsync(ct);
        try
        {
            var target = await ResolveAsync(ct);
            if (target is null) return null;

            var payload = Encoding.UTF8.GetBytes(text + "\n");
            for (var attempt = 0; attempt < 2; attempt++)
            {
                var udp = EnsureSocket(target);
                try
                {
                    await udp.SendAsync(payload, target, ct);
                    using var timeoutCts = CancellationTokenSource.CreateLinkedTokenSource(ct);
                    timeoutCts.CancelAfter(TimeoutMs);
                    var deadline = DateTime.UtcNow.AddMilliseconds(TimeoutMs);

                    while (DateTime.UtcNow < deadline)
                    {
                        var result = await udp.ReceiveAsync(timeoutCts.Token);
                        if (!result.RemoteEndPoint.Address.Equals(target.Address) || result.RemoteEndPoint.Port != target.Port)
                            continue;
                        var line = Encoding.UTF8.GetString(result.Buffer).Trim();
                        if (string.IsNullOrEmpty(expectedPrefix) || line.StartsWith(expectedPrefix, StringComparison.Ordinal))
                            return line;
                    }
                }
                catch (OperationCanceledException) when (!ct.IsCancellationRequested)
                {
                    // retry once on single lost datagram
                }
                catch (SocketException)
                {
                    Close();
                }
                catch (ObjectDisposedException)
                {
                    _udp = null;
                }
            }
            return null;
        }
        finally
        {
            _ioLock.Release();
        }
    }

    public async Task<string?> VersionAsync(CancellationToken ct = default)
    {
        var reply = await CommandAsync("VERSION", "", ct);
        return reply is not null && VersionRegex().IsMatch(reply) ? reply : null;
    }

    [GeneratedRegex(@"^\d+\.\d+")]
    private static partial Regex VersionRegex();

    public async Task<string?> StatusAsync(CancellationToken ct = default)
    {
        var reply = await CommandAsync("GET_STATUS", "GET_STATUS", ct);
        if (reply is null) return null;
        var status = reply["GET_STATUS".Length..].Trim();
        var spaceIdx = status.IndexOfAny([' ', '\t']);
        var content = spaceIdx >= 0 ? status[spaceIdx..].TrimStart() : "";
        if (!string.Equals(content, _lastContent, StringComparison.Ordinal))
        {
            _lastContent = content;
            _ramMode = false;
        }
        return status;
    }

    private async Task<byte[]?> ReadChunkAsync(uint address, int length, CancellationToken ct)
    {
        if (_ramMode)
        {
            var offset = RamOffset(address);
            if (offset is null) return null;
            var reply = await CommandAsync($"READ_CORE_RAM {offset.Value:x} {length}", "READ_CORE_RAM", ct);
            return reply is null ? null : ParseReadReply(reply, offset.Value, length, "READ_CORE_RAM");
        }

        var memReply = await CommandAsync($"READ_CORE_MEMORY {address:x} {length}", "READ_CORE_MEMORY", ct);
        if (memReply is not null && memReply.Contains("no memory map", StringComparison.OrdinalIgnoreCase))
        {
            _ramMode = true;
            return await ReadChunkAsync(address, length, ct);
        }
        return memReply is null ? null : ParseReadReply(memReply, address, length, "READ_CORE_MEMORY");
    }

    public async Task<byte[]?> ReadAsync(uint address, int length, CancellationToken ct = default)
    {
        var output = new byte[length];
        var done = 0;
        while (done < length && !ct.IsCancellationRequested)
        {
            var size = Math.Min(ChunkSizes[_chunkIndex], length - done);
            var part = await ReadChunkAsync((uint)(address + done), size, ct);
            if (part is null)
            {
                if (_ramMode && RamOffset((uint)(address + done)) is null) return null;
                if (_chunkIndex < ChunkSizes.Length - 1)
                {
                    _chunkIndex++;
                    continue;
                }
                return null;
            }
            part.CopyTo(output, done);
            done += part.Length;
        }
        return done == length ? output : null;
    }

    public static uint? RamOffset(uint address) =>
        address is >= 0x02000000u and <= 0x02ffffffu ? address & 0x3fffffu : null;

    public static byte[]? ParseReadReply(string reply, uint expectedAddress, int expectedLength, string expectedCommand = "READ_CORE_MEMORY")
    {
        var parts = reply.Trim().Split((char[]?)null, StringSplitOptions.RemoveEmptyEntries);
        if (parts.Length < 3 || !string.Equals(parts[0], expectedCommand, StringComparison.Ordinal))
            return null;

        var addrToken = parts[1].StartsWith("0x", StringComparison.OrdinalIgnoreCase) ? parts[1][2..] : parts[1];
        if (!uint.TryParse(addrToken, System.Globalization.NumberStyles.HexNumber, null, out var addr) || addr != expectedAddress)
            return null;
        if (parts[2] == "-1") return null;

        var hexCount = parts.Length - 2;
        if (hexCount != expectedLength) return null;

        var bytes = new byte[expectedLength];
        for (var i = 0; i < expectedLength; i++)
        {
            var hex = parts[i + 2];
            if (hex.Length != 2 || !byte.TryParse(hex, System.Globalization.NumberStyles.HexNumber, null, out var b))
                return null;
            bytes[i] = b;
        }
        return bytes;
    }
}
