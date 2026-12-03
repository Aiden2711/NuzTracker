using System.Buffers.Binary;
using System.Net.Sockets;
using System.Text;
using NuzTracker.Api;
using NuzTracker.Api.Sync;

namespace NuzTracker.Tests;

public sealed class RamSyncTests
{
    private static byte[] BuildSyntheticGen3Mon(
        uint pid,
        uint otid,
        ushort internalSpecies,
        string nickname,
        byte metLoc,
        bool isEgg = false,
        byte? level = null,
        ushort? hp = null)
    {
        var size = level.HasValue ? RamPokemonDecoder.Gen3PartySize : RamPokemonDecoder.Gen3BoxSize;
        var mon = new byte[size];
        BinaryPrimitives.WriteUInt32LittleEndian(mon.AsSpan(0), pid);
        BinaryPrimitives.WriteUInt32LittleEndian(mon.AsSpan(4), otid);
        CharMaps.EncodeGen3(nickname, 10).CopyTo(mon, 0x08);
        mon[0x12] = 2; // English
        mon[0x13] = 0x02; // HasSpecies flag

        // Prepare unencrypted G, A, E, M (12 bytes each)
        var gaem = new byte[48];
        BinaryPrimitives.WriteUInt16LittleEndian(gaem.AsSpan(0), internalSpecies); // Growth: species
        gaem[36 + 1] = metLoc; // Misc: metLocation
        BinaryPrimitives.WriteUInt32LittleEndian(gaem.AsSpan(36 + 4), isEgg ? (1u << 30) : 0u);

        ushort checksum = 0;
        for (var i = 0; i < 48; i += 2)
            checksum = unchecked((ushort)(checksum + BinaryPrimitives.ReadUInt16LittleEndian(gaem.AsSpan(i))));
        BinaryPrimitives.WriteUInt16LittleEndian(mon.AsSpan(0x1c), checksum);

        string[] orders =
        [
            "GAEM", "GAME", "GEAM", "GEMA", "GMAE", "GMEA", "AGEM", "AGME", "AEGM", "AEMG", "AMGE", "AMEG",
            "EGAM", "EGMA", "EAGM", "EAMG", "EMGA", "EMAG", "MGAE", "MGEA", "MAGE", "MAEG", "MEGA", "MEAG"
        ];
        var order = orders[(int)(pid % 24u)];
        var key = pid ^ otid;
        ReadOnlySpan<char> gaemLetters = ['G', 'A', 'E', 'M'];
        var arranged = new byte[48];
        for (var pos = 0; pos < 4; pos++)
        {
            var srcIdx = gaemLetters.IndexOf(order[pos]);
            Array.Copy(gaem, srcIdx * 12, arranged, pos * 12, 12);
        }
        for (var i = 0; i < 48; i += 4)
        {
            var plain = BinaryPrimitives.ReadUInt32LittleEndian(arranged.AsSpan(i));
            BinaryPrimitives.WriteUInt32LittleEndian(mon.AsSpan(0x20 + i), plain ^ key);
        }

        if (level.HasValue)
        {
            mon[0x54] = level.Value;
            mon[0x55] = 0xff;
            BinaryPrimitives.WriteUInt16LittleEndian(mon.AsSpan(0x56), hp ?? 25);
        }

        return mon;
    }

    private static byte[] BuildSyntheticGen4Mon(
        uint pid,
        ushort tid,
        ushort sid,
        ushort species,
        string? nickname,
        ushort metLocation,
        byte? level = null,
        ushort? hp = null)
    {
        var size = level.HasValue ? RamPokemonDecoder.Gen4PartySize : RamPokemonDecoder.Gen4BoxSize;
        var mon = new byte[size];
        BinaryPrimitives.WriteUInt32LittleEndian(mon.AsSpan(0), pid);

        var abcd = new byte[128];
        BinaryPrimitives.WriteUInt16LittleEndian(abcd.AsSpan(0x00), species);
        BinaryPrimitives.WriteUInt16LittleEndian(abcd.AsSpan(0x04), tid);
        BinaryPrimitives.WriteUInt16LittleEndian(abcd.AsSpan(0x06), sid);

        uint ivWord = nickname is not null ? (1u << 31) : 0u;
        BinaryPrimitives.WriteUInt32LittleEndian(abcd.AsSpan(0x20 + 0x10), ivWord);
        BinaryPrimitives.WriteUInt16LittleEndian(abcd.AsSpan(0x20 + 0x1e), metLocation);
        if (nickname is not null)
        {
            var words = CharMaps.EncodeGen4(nickname, 11);
            for (var i = 0; i < 11; i++)
                BinaryPrimitives.WriteUInt16LittleEndian(abcd.AsSpan(0x40 + i * 2), words[i]);
        }

        ushort checksum = 0;
        for (var i = 0; i < 128; i += 2)
            checksum = unchecked((ushort)(checksum + BinaryPrimitives.ReadUInt16LittleEndian(abcd.AsSpan(i))));
        BinaryPrimitives.WriteUInt16LittleEndian(mon.AsSpan(0x06), checksum);

        string[] orders =
        [
            "ABCD", "ABDC", "ACBD", "ACDB", "ADBC", "ADCB", "BACD", "BADC", "BCAD", "BCDA", "BDAC", "BDCA",
            "CABD", "CADB", "CBAD", "CBDA", "CDAB", "CDBA", "DABC", "DACB", "DBAC", "DBCA", "DCAB", "DCBA"
        ];
        var order = orders[(int)(((pid >> 13) & 31u) % 24u)];
        ReadOnlySpan<char> abcdLetters = ['A', 'B', 'C', 'D'];
        for (var pos = 0; pos < 4; pos++)
        {
            var srcIdx = abcdLetters.IndexOf(order[pos]);
            Array.Copy(abcd, srcIdx * 32, mon, 0x08 + pos * 32, 32);
        }

        RamPokemonDecoder.Gen4Crypt(mon.AsSpan(), 0x08, 0x88, checksum);

        if (level.HasValue)
        {
            mon[0x88 + 0x04] = level.Value;
            BinaryPrimitives.WriteUInt16LittleEndian(mon.AsSpan(0x88 + 0x06), hp ?? 30);
            RamPokemonDecoder.Gen4Crypt(mon.AsSpan(), 0x88, RamPokemonDecoder.Gen4PartySize, pid);
        }

        return mon;
    }

    [Fact]
    public void CharMaps_RoundTripGen3AndGen4()
    {
        var g3Bytes = CharMaps.EncodeGen3("Brix-1!", 10);
        Assert.Equal("Brix-1!", CharMaps.DecodeGen3(g3Bytes));

        var g4Words = CharMaps.EncodeGen4("Mewtwo♂", 11);
        Assert.Equal("Mewtwo♂", CharMaps.DecodeGen4(g4Words));
    }

    [Fact]
    public void DecodeGen3AndGen4_HandlesValidAndCorruptedChecksums()
    {
        var g3 = BuildSyntheticGen3Mon(0x12345678u, 0x11112222u, 25, "SPARKY", 16, level: 14, hp: 28);
        var dec3 = RamPokemonDecoder.DecodeGen3Mon(g3, null);
        Assert.NotNull(dec3);
        Assert.Equal("12345678-11112222", dec3!.GameKey);
        Assert.Equal(25, dec3.Species);
        Assert.Equal("SPARKY", dec3.Nickname);
        Assert.Equal(16, dec3.MetLocation);
        Assert.Equal(14, dec3.Level);
        Assert.Equal(28, dec3.Hp);

        g3[0x1c] ^= 0xff; // break checksum
        Assert.Null(RamPokemonDecoder.DecodeGen3Mon(g3, null));

        var g4 = BuildSyntheticGen4Mon(0xaabbccddu, 0x1234, 0x5678, 390, "Chim", 2001, level: 11, hp: 33);
        var dec4 = RamPokemonDecoder.DecodeGen4Mon(g4);
        Assert.NotNull(dec4);
        Assert.Equal("aabbccdd-12345678", dec4!.GameKey);
        Assert.Equal(390, dec4.Species);
        Assert.Equal("Chim", dec4.Nickname);
        Assert.Equal(2001, dec4.MetLocation);
        Assert.Equal(11, dec4.Level);
        Assert.Equal(33, dec4.Hp);

        g4[0x06] ^= 0x01;
        Assert.Null(RamPokemonDecoder.DecodeGen4Mon(g4));
    }

    [Fact]
    public void ScanWindowsAndBattleOpponents_WorkForGen3AndGen4()
    {
        var prof = EmulatorProfiles.ProfileFor("BPEE")!;
        var mem = new byte[0x2000];
        var mon1 = BuildSyntheticGen3Mon(0x10000001u, 0xaaaa1111u, 1, "BULBY", 1, level: 5, hp: 20);
        Array.Copy(mon1, 0, mem, 0x100, mon1.Length);
        for (var s = 1; s < 6; s++) mem[0x100 + s * RamPokemonDecoder.Gen3PartySize + 0x55] = 0xff;

        var windows = RamPokemonDecoder.FindPartyWindows(mem, 0x02000000u, 3, null);
        Assert.Single(windows);
        Assert.Equal(0x02000100u, windows[0].Address);

        var picked = RamPokemonDecoder.ChoosePlayerParty(windows, prof, _ => false);
        Assert.Equal(0x02000100u, picked?.Address);

        // Build Gen3 BattleMons: player battler at 0x800, enemy at 0x858, gBattleOutcome at 0x800+0x2b6 == 0
        var playerPid = 0x10000001u;
        var enemyPid = 0x20000002u;
        BinaryPrimitives.WriteUInt32LittleEndian(mem.AsSpan(0x800 + 0x48), playerPid);
        BinaryPrimitives.WriteUInt32LittleEndian(mem.AsSpan(0x800 + RamPokemonDecoder.BattleMonSize + 0x48), enemyPid);
        BinaryPrimitives.WriteUInt16LittleEndian(mem.AsSpan(0x800 + RamPokemonDecoder.BattleMonSize + 0x00), 16); // Pidgey
        BinaryPrimitives.WriteUInt16LittleEndian(mem.AsSpan(0x800 + RamPokemonDecoder.BattleMonSize + 0x28), 12); // HP
        mem[0x800 + RamPokemonDecoder.BattleMonSize + 0x2a] = 4; // Lv
        BinaryPrimitives.WriteUInt16LittleEndian(mem.AsSpan(0x800 + RamPokemonDecoder.BattleMonSize + 0x2c), 18); // MaxHP
        BinaryPrimitives.WriteUInt32LittleEndian(mem.AsSpan(0x800 + RamPokemonDecoder.BattleMonSize + 0x54), 0xaaaa1111u); // wild matches player

        var foundBattle = RamPokemonDecoder.FindBattleMons(mem, 0x02000000u, [enemyPid], [playerPid]);
        Assert.Equal(0x02000800u, foundBattle);

        var span = RamPokemonDecoder.BattleSpan("e")!.Value;
        var opp = RamPokemonDecoder.ReadOpponent(mem.AsSpan(0x800, span), "e", [enemyPid], 0xaaaa1111u, null);
        Assert.NotNull(opp);
        Assert.Equal(16, opp!.Species);
        Assert.True(opp.Wild);
        Assert.Equal(12, opp.Hp);
    }

    [Fact]
    public void RetroArchParsingAndHostAllowlist_EnforcePrivateNetworkRules()
    {
        Assert.Equal((uint?)0x0024284u, RetroArchUdpClient.RamOffset(0x02024284u));
        Assert.Null(RetroArchUdpClient.RamOffset(0x03000000u));

        var parsed = RetroArchUdpClient.ParseReadReply("READ_CORE_MEMORY 2024284 0a ff 1b", 0x02024284u, 3);
        Assert.Equal([0x0a, 0xff, 0x1b], parsed);
        Assert.Null(RetroArchUdpClient.ParseReadReply("READ_CORE_MEMORY 2024284 -1 error", 0x02024284u, 3));

        Assert.True(HostAllowlist.IsIpAllowed("127.0.0.1"));
        Assert.True(HostAllowlist.IsIpAllowed("192.168.1.44"));
        Assert.True(HostAllowlist.IsIpAllowed("10.0.0.5"));
        Assert.True(HostAllowlist.IsIpAllowed("100.100.1.2")); // Tailscale
        Assert.False(HostAllowlist.IsIpAllowed("8.8.8.8"));
        Assert.False(HostAllowlist.IsIpAllowed("1.1.1.1"));
    }

    [Fact]
    public async Task LuaBridgeServer_AcceptsHandshakeAndReadsMemory()
    {
        using var server = new LuaBridgeServer();
        Assert.True(server.Start(0, code => code == "TESTCODE"));

        using var tcp = new TcpClient();
        await tcp.ConnectAsync("127.0.0.1", server.ActualPort);
        await using var stream = tcp.GetStream();

        await stream.WriteAsync(Encoding.UTF8.GetBytes("HELLO TESTCODE mgba\n"));
        var buf = new byte[1024];
        var n = await stream.ReadAsync(buf);
        Assert.Contains("OK", Encoding.UTF8.GetString(buf, 0, n));

        var bridgeClient = new BridgeClient(server, "TESTCODE");
        Assert.Equal("PLAYING mgba", await bridgeClient.StatusAsync());

        // Start a read and drive Lua side from client socket
        var readTask = bridgeClient.ReadAsync(0x02000100u, 2);
        await stream.WriteAsync(Encoding.UTF8.GetBytes("NEXT\n"));
        n = await stream.ReadAsync(buf);
        var cmd = Encoding.UTF8.GetString(buf, 0, n);
        Assert.Contains("READ 2000100 2", cmd);

        await stream.WriteAsync(Encoding.UTF8.GetBytes("DATA 2000100 abcd\n"));
        var data = await readTask;
        Assert.Equal([0xab, 0xcd], data);
    }

    [Fact]
    public void RamSyncReconciler_AppliesAutoAndProposePoliciesAndWithdraws()
    {
        var mon = new GameMon("deadbeef-12345678", 25, "Spark", false, 16, false, 0, 12, 20);
        var ctxAuto = new ReconcileContext
        {
            Encounters = [],
            Locations = new Dictionary<string, int[]> { ["16"] = [2] },
            RouteIds = [1, 2],
            StaticRouteIds = [1],
            StarterRouteId = 1,
            RouteFamilies = _ => [25],
            FamilyOf = id => id,
            InDex = _ => true,
            BadgeCaps = [10, 20],
            DefeatedCapIds = [],
            IsDefaultName = (id, name) => id == 25 && string.Equals(name, "PIKACHU", StringComparison.OrdinalIgnoreCase),
            OpenDeathKeys = [],
            OpenCatchKeys = [],
            Policy = new SyncPolicy { Catches = "auto", Badges = "propose", Deaths = "propose" }
        };

        // First Pokémon on starter route auto-entered; badge 0 proposed
        var steps = RamSyncReconciler.Reconcile(new ReconcileInput([mon], [], [true, false]), ctxAuto);
        Assert.Contains(steps, s => s is CatchStep cs && cs.RouteId == 1 && cs.PokemonId == 25);
        Assert.Contains(steps, s => s is ProposeBadgeStep pb && pb.LevelCapId == 10);

        // Death proposed at 0 HP and withdrawn when healed
        var deadMon = mon with { Hp = 0 };
        var ctxKnown = new ReconcileContext
        {
            Encounters = [new KnownSyncEncounter(1, 25, 25, "Spark", mon.GameKey, true)],
            Locations = ctxAuto.Locations,
            RouteIds = ctxAuto.RouteIds,
            StaticRouteIds = ctxAuto.StaticRouteIds,
            StarterRouteId = 1,
            RouteFamilies = ctxAuto.RouteFamilies,
            FamilyOf = ctxAuto.FamilyOf,
            InDex = ctxAuto.InDex,
            BadgeCaps = ctxAuto.BadgeCaps,
            DefeatedCapIds = [10],
            IsDefaultName = ctxAuto.IsDefaultName,
            OpenDeathKeys = [],
            OpenCatchKeys = [],
            OpenBadgeKeys = [RamSyncReconciler.BadgeKey(10)],
            Policy = ctxAuto.Policy
        };
        var deathSteps = RamSyncReconciler.Reconcile(new ReconcileInput([deadMon], [], [true, false]), ctxKnown);
        Assert.Contains(deathSteps, s => s is ProposeDeathStep pd && pd.GameKey == mon.GameKey);
        Assert.Contains(deathSteps, s => s is WithdrawStep ws && ws.ProposalKind == "BADGE");

        var ctxWithdraw = new ReconcileContext
        {
            Encounters = ctxKnown.Encounters,
            Locations = ctxAuto.Locations,
            RouteIds = ctxAuto.RouteIds,
            StaticRouteIds = ctxAuto.StaticRouteIds,
            StarterRouteId = 1,
            RouteFamilies = ctxAuto.RouteFamilies,
            FamilyOf = ctxAuto.FamilyOf,
            InDex = ctxAuto.InDex,
            BadgeCaps = ctxAuto.BadgeCaps,
            DefeatedCapIds = [10],
            IsDefaultName = ctxAuto.IsDefaultName,
            OpenDeathKeys = [mon.GameKey],
            OpenCatchKeys = [],
            Policy = ctxAuto.Policy
        };
        var healSteps = RamSyncReconciler.Reconcile(new ReconcileInput([mon], [], [true, false]), ctxWithdraw);
        Assert.Contains(healSteps, s => s is WithdrawStep ws && ws.ProposalKind == "DEATH" && ws.GameKey == mon.GameKey);
    }
}
