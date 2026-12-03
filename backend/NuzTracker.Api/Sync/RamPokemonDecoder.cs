using System.Buffers.Binary;

namespace NuzTracker.Api.Sync;

public sealed record GameMon(
    string GameKey,
    int Species,
    string? Nickname,
    bool IsEgg,
    int MetLocation,
    bool Shiny,
    int Form,
    int? Level,
    int? Hp
);

public sealed record PartyWindow(uint Address, List<GameMon> Mons);

public sealed record BattleOpponent(
    uint Pid,
    string Battle,
    int Species,
    int Level,
    int Hp,
    int MaxHp,
    string? Status,
    bool Wild
);

public static class RamPokemonDecoder
{
    public const int Gen3BoxSize = 80;
    public const int Gen3PartySize = 100;
    public const int Gen4BoxSize = 136;
    public const int Gen4PartySize = 236;
    public const int PartySlots = 6;

    public const int BattleMonSize = 0x58;
    public const int Gen4BattleMonSize = 0xc0;
    public const int Gen4BattleSpan = 4 * Gen4BattleMonSize;

    private static readonly string[] Gen3Order =
    [
        "GAEM", "GAME", "GEAM", "GEMA", "GMAE", "GMEA", "AGEM", "AGME", "AEGM", "AEMG", "AMGE", "AMEG",
        "EGAM", "EGMA", "EAGM", "EAMG", "EMGA", "EMAG", "MGAE", "MGEA", "MAGE", "MAEG", "MEGA", "MEAG"
    ];

    private static readonly string[] Gen4Order =
    [
        "ABCD", "ABDC", "ACBD", "ACDB", "ADBC", "ADCB", "BACD", "BADC", "BCAD", "BCDA", "BDAC", "BDCA",
        "CABD", "CADB", "CBAD", "CBDA", "CDAB", "CDBA", "DABC", "DACB", "DBAC", "DBCA", "DCAB", "DCBA"
    ];

    private static bool IsShiny(uint pid, uint tid, uint sid) =>
        ((tid ^ sid ^ (pid >> 16) ^ (pid & 0xffffu)) & 0xffffu) < 8;

    public static int? Gen3National(int internalId, IReadOnlyDictionary<string, int>? internalToNational)
    {
        if (internalId is >= 1 and <= 251) return internalId;
        if (internalToNational is not null && internalToNational.TryGetValue(internalId.ToString(), out var nat))
            return nat;
        return null;
    }

    public static byte[] Gen3Blocks(ReadOnlySpan<byte> mon)
    {
        var pid = BinaryPrimitives.ReadUInt32LittleEndian(mon);
        var otid = BinaryPrimitives.ReadUInt32LittleEndian(mon[4..]);
        var key = pid ^ otid;
        Span<byte> data = stackalloc byte[48];
        for (var i = 0; i < 48; i += 4)
        {
            var decrypted = BinaryPrimitives.ReadUInt32LittleEndian(mon[(0x20 + i)..]) ^ key;
            BinaryPrimitives.WriteUInt32LittleEndian(data[i..], decrypted);
        }
        var order = Gen3Order[(int)(pid % 24u)];
        var outBlocks = new byte[48];
        ReadOnlySpan<char> want = ['G', 'A', 'E', 'M'];
        for (var idx = 0; idx < 4; idx++)
        {
            var at = order.IndexOf(want[idx]);
            data.Slice(at * 12, 12).CopyTo(outBlocks.AsSpan(idx * 12, 12));
        }
        return outBlocks;
    }

    public static GameMon? DecodeGen3Mon(ReadOnlySpan<byte> mon, IReadOnlyDictionary<string, int>? gen3InternalMap)
    {
        if (mon.Length < Gen3BoxSize) return null;
        var pid = BinaryPrimitives.ReadUInt32LittleEndian(mon);
        var otid = BinaryPrimitives.ReadUInt32LittleEndian(mon[4..]);
        if (pid == 0 && otid == 0) return null;

        var blocks = Gen3Blocks(mon);
        ushort sum = 0;
        for (var i = 0; i < 48; i += 2)
            sum = unchecked((ushort)(sum + BinaryPrimitives.ReadUInt16LittleEndian(blocks.AsSpan(i))));
        if (sum != BinaryPrimitives.ReadUInt16LittleEndian(mon[0x1c..])) return null;

        var speciesInternal = BinaryPrimitives.ReadUInt16LittleEndian(blocks);
        var species = Gen3National(speciesInternal, gen3InternalMap);
        if (species is null) return null;

        var ivWord = BinaryPrimitives.ReadUInt32LittleEndian(blocks.AsSpan(36 + 4));
        var isParty = mon.Length >= Gen3PartySize;
        return new GameMon(
            GameKey: $"{pid:x8}-{otid:x8}",
            Species: species.Value,
            Nickname: CharMaps.DecodeGen3(mon.Slice(0x08, 10)),
            IsEgg: ((ivWord >> 30) & 1u) == 1u,
            MetLocation: blocks[36 + 1],
            Shiny: IsShiny(pid, otid & 0xffffu, otid >> 16),
            Form: 0,
            Level: isParty ? mon[0x54] : null,
            Hp: isParty ? BinaryPrimitives.ReadUInt16LittleEndian(mon[0x56..]) : null
        );
    }

    public static void Gen4Crypt(Span<byte> data, int from, int to, uint seed)
    {
        var s = seed;
        for (var i = from; i < to; i += 2)
        {
            s = unchecked(s * 0x41c64e6du + 0x6073u);
            var word = BinaryPrimitives.ReadUInt16LittleEndian(data[i..]);
            BinaryPrimitives.WriteUInt16LittleEndian(data[i..], (ushort)(word ^ (ushort)(s >> 16)));
        }
    }

    public static byte[] Gen4Blocks(ReadOnlySpan<byte> mon)
    {
        Span<byte> copy = stackalloc byte[Gen4BoxSize];
        mon[..Gen4BoxSize].CopyTo(copy);
        var seed = BinaryPrimitives.ReadUInt16LittleEndian(copy[0x06..]);
        Gen4Crypt(copy, 0x08, 0x88, seed);
        var pid = BinaryPrimitives.ReadUInt32LittleEndian(copy);
        var order = Gen4Order[(int)(((pid >> 13) & 31u) % 24u)];
        var outBlocks = new byte[128];
        ReadOnlySpan<char> want = ['A', 'B', 'C', 'D'];
        for (var idx = 0; idx < 4; idx++)
        {
            var at = order.IndexOf(want[idx]);
            copy.Slice(0x08 + at * 32, 32).CopyTo(outBlocks.AsSpan(idx * 32, 32));
        }
        return outBlocks;
    }

    public static GameMon? DecodeGen4Mon(ReadOnlySpan<byte> mon)
    {
        if (mon.Length < Gen4BoxSize) return null;
        var pid = BinaryPrimitives.ReadUInt32LittleEndian(mon);
        var checksum = BinaryPrimitives.ReadUInt16LittleEndian(mon[0x06..]);
        if (pid == 0 && checksum == 0) return null;

        var blocks = Gen4Blocks(mon);
        ushort sum = 0;
        for (var i = 0; i < 128; i += 2)
            sum = unchecked((ushort)(sum + BinaryPrimitives.ReadUInt16LittleEndian(blocks.AsSpan(i))));
        if (sum != checksum) return null;

        var species = BinaryPrimitives.ReadUInt16LittleEndian(blocks);
        if (species is < 1 or > 493) return null;

        var tid = BinaryPrimitives.ReadUInt16LittleEndian(blocks.AsSpan(0x04));
        var sid = BinaryPrimitives.ReadUInt16LittleEndian(blocks.AsSpan(0x06));
        var ivWord = BinaryPrimitives.ReadUInt32LittleEndian(blocks.AsSpan(0x20 + 0x10));
        var nicknamed = (ivWord >> 31) == 1u;
        string? nickname = null;
        if (nicknamed)
        {
            Span<ushort> words = stackalloc ushort[11];
            for (var i = 0; i < 11; i++)
                words[i] = BinaryPrimitives.ReadUInt16LittleEndian(blocks.AsSpan(0x40 + i * 2));
            nickname = CharMaps.DecodeGen4(words);
        }

        var metPt = BinaryPrimitives.ReadUInt16LittleEndian(blocks.AsSpan(0x20 + 0x1e));
        var metDp = BinaryPrimitives.ReadUInt16LittleEndian(blocks.AsSpan(0x60 + 0x18));

        int? level = null;
        int? hp = null;
        if (mon.Length >= Gen4PartySize)
        {
            Span<byte> partyTail = stackalloc byte[Gen4PartySize - Gen4BoxSize];
            mon.Slice(Gen4BoxSize, partyTail.Length).CopyTo(partyTail);
            Gen4Crypt(partyTail, 0, partyTail.Length, pid);
            level = partyTail[0x04];
            hp = BinaryPrimitives.ReadUInt16LittleEndian(partyTail[0x06..]);
        }

        return new GameMon(
            GameKey: $"{pid:x8}-{tid:x4}{sid:x4}",
            Species: species,
            Nickname: nickname,
            IsEgg: ((ivWord >> 30) & 1u) == 1u,
            MetLocation: metPt != 0 ? metPt : metDp,
            Shiny: IsShiny(pid, tid, sid),
            Form: blocks[0x20 + 0x18] >> 3,
            Level: level,
            Hp: hp
        );
    }

    public static bool IsEmptySlot(ReadOnlySpan<byte> mem, int at, int generation, bool isParty = true)
    {
        var size = generation == 3
            ? (isParty ? Gen3PartySize : Gen3BoxSize)
            : (isParty ? Gen4PartySize : Gen4BoxSize);
        if (at < 0 || at + size > mem.Length) return false;
        if (generation == 3)
        {
            for (var i = 0; i < size; i++)
            {
                if (mem[at + i] != 0 && !(isParty && i == 0x55 && mem[at + i] == 0xff))
                    return false;
            }
            return true;
        }

        var allZero = true;
        for (var i = 0; i < size; i++)
        {
            if (mem[at + i] != 0)
            {
                allZero = false;
                break;
            }
        }
        if (allZero) return true;

        for (var i = 0; i < 8; i++)
            if (mem[at + i] != 0) return false;

        Span<byte> slot = stackalloc byte[Gen4PartySize];
        var work = slot[..size];
        mem.Slice(at, size).CopyTo(work);
        Gen4Crypt(work, 0x08, Gen4BoxSize, 0);
        if (isParty) Gen4Crypt(work, Gen4BoxSize, Gen4PartySize, 0);
        for (var i = 0; i < size; i++)
            if (work[i] != 0) return false;
        return true;
    }

    private static bool Plausible(ReadOnlySpan<byte> mem, int at, int generation)
    {
        if (generation == 3)
        {
            var lang = mem[at + 0x12];
            return lang is >= 1 and <= 7 && (mem[at + 0x13] & 0x02) != 0;
        }
        return mem[at + 4] == 0 && mem[at + 5] == 0 && (mem[at] | mem[at + 1] | mem[at + 2] | mem[at + 3]) != 0;
    }

    private static GameMon? DecodeAt(ReadOnlySpan<byte> mem, int at, int generation, bool isParty, IReadOnlyDictionary<string, int>? gen3Map)
    {
        var size = generation == 3
            ? (isParty ? Gen3PartySize : Gen3BoxSize)
            : (isParty ? Gen4PartySize : Gen4BoxSize);
        if (at < 0 || at + size > mem.Length || !Plausible(mem, at, generation)) return null;
        var slot = mem.Slice(at, size);
        return generation == 3 ? DecodeGen3Mon(slot, gen3Map) : DecodeGen4Mon(slot);
    }

    public static List<PartyWindow> FindPartyWindows(ReadOnlySpan<byte> mem, uint baseAddress, int generation, IReadOnlyDictionary<string, int>? gen3Map)
    {
        var size = generation == 3 ? Gen3PartySize : Gen4PartySize;
        var windows = new List<PartyWindow>();
        for (var at = 0; at + size <= mem.Length; at += 4)
        {
            var first = DecodeAt(mem, at, generation, isParty: true, gen3Map);
            if (first is null) continue;
            var mons = new List<GameMon> { first };
            var ok = true;
            var ended = false;
            for (var s = 1; s < PartySlots; s++)
            {
                var slotAt = at + s * size;
                if (slotAt + size > mem.Length)
                {
                    ok = false;
                    break;
                }
                var mon = ended ? null : DecodeAt(mem, slotAt, generation, isParty: true, gen3Map);
                if (mon is not null) mons.Add(mon);
                else if (IsEmptySlot(mem, slotAt, generation, isParty: true)) ended = true;
                else
                {
                    ok = false;
                    break;
                }
            }
            if (ok) windows.Add(new PartyWindow((uint)(baseAddress + at), mons));
        }
        return windows;
    }

    public static string TrainerOf(GameMon mon) => mon.GameKey.Split('-')[1];

    public static string? LikelyPlayerId(IEnumerable<PartyWindow> windows)
    {
        var counts = new Dictionary<string, int>(StringComparer.Ordinal);
        foreach (var w in windows)
        {
            foreach (var m in w.Mons)
            {
                var tr = TrainerOf(m);
                counts[tr] = counts.GetValueOrDefault(tr) + 1;
            }
        }
        string? best = null;
        var bestCount = -1;
        foreach (var (id, n) in counts)
        {
            if (best is null || n > bestCount)
            {
                best = id;
                bestCount = n;
            }
        }
        return best;
    }

    public static PartyWindow? ChoosePlayerParty(
        List<PartyWindow> windows,
        EmulatorProfile profile,
        Func<uint, bool> isTeamOrEmptyAt,
        Func<PartyWindow, bool>? isSaveCopy = null)
    {
        if (windows.Count == 0) return null;
        var pairSpan = (uint)(PartySlots * (profile.Generation == 3 ? Gen3PartySize : Gen4PartySize));
        uint PartnerOf(PartyWindow w) => profile.PlayerPartyFirst ? w.Address + pairSpan : w.Address - pairSpan;

        var live = isSaveCopy is null ? windows : windows.Where(w => !isSaveCopy(w)).ToList();
        var baseList = live.Count > 0 ? live : windows;
        var candidates = profile.Generation == 3 ? baseList.Where(w => isTeamOrEmptyAt(PartnerOf(w))).ToList() : baseList;
        var pool = candidates.Count > 0 ? candidates : baseList;
        var player = LikelyPlayerId(windows);
        var pairedWithTeam = windows.Select(w => w.Address).ToHashSet();

        int Score(PartyWindow w) =>
            w.Mons.Count(m => TrainerOf(m) == player) * 2 + (pairedWithTeam.Contains(PartnerOf(w)) ? 1 : 0);

        var best = pool[0];
        var bestScore = Score(best);
        for (var i = 1; i < pool.Count; i++)
        {
            var s = Score(pool[i]);
            if (s > bestScore)
            {
                best = pool[i];
                bestScore = s;
            }
        }
        return best;
    }

    public static List<GameMon> FindBoxMons(ReadOnlySpan<byte> mem, int generation, IReadOnlyDictionary<string, int>? gen3Map, int? limit = null)
    {
        var maxLimit = limit ?? mem.Length;
        var size = generation == 3 ? Gen3BoxSize : Gen4BoxSize;
        var outMons = new List<GameMon>();
        for (var at = 0; at < maxLimit && at + size <= mem.Length; at += 4)
        {
            var mon = DecodeAt(mem, at, generation, isParty: false, gen3Map);
            if (mon is null) continue;
            var next = at + size;
            if (next + size <= mem.Length && (DecodeAt(mem, next, generation, isParty: false, gen3Map) is not null || IsEmptySlot(mem, next, generation, isParty: false)))
            {
                outMons.Add(mon);
                at += size - 4;
            }
        }
        return outMons;
    }

    public static bool FlagSet(ReadOnlySpan<byte> flags, int flag)
    {
        var byteIndex = flag >> 3;
        if (byteIndex < 0 || byteIndex >= flags.Length) return false;
        return (flags[byteIndex] & (1 << (flag & 7))) != 0;
    }

    public static bool[]? Gen3Badges(
        ReadOnlySpan<byte> mem,
        uint baseAddress,
        List<PartyWindow> windows,
        PartyWindow live,
        BadgeFlagSpec? spec)
    {
        if (spec is null) return null;
        var liveKeys = live.Mons.Select(m => m.GameKey).ToHashSet(StringComparer.Ordinal);
        foreach (var w in windows)
        {
            if (w.Address == live.Address) continue;
            var atLong = (long)w.Address - baseAddress;
            if (atLong < 4 || atLong > mem.Length) continue;
            var at = (int)atLong;
            var count = BinaryPrimitives.ReadUInt32LittleEndian(mem[(at - 4)..]);
            if (count != w.Mons.Count) continue;
            if (!w.Mons.Any(m => liveKeys.Contains(m.GameKey))) continue;
            var flagsAt = at + spec.FlagsFromParty;
            if (flagsAt < 0 || flagsAt + 0x200 > mem.Length) continue;
            var flags = mem.Slice(flagsAt, 0x200);
            var badges = new bool[spec.Count];
            for (var i = 0; i < spec.Count; i++)
                badges[i] = FlagSet(flags, spec.FirstFlag + i);
            return badges;
        }
        return null;
    }

    public static (uint SaveBlock1, uint SaveBlock2)? FindSaveBlocks(
        ReadOnlySpan<byte> mem,
        uint baseAddress,
        uint otId,
        ReadOnlySpan<byte> otName,
        BadgeFlagSpec? spec)
    {
        if (spec?.SaveBlock2ToSaveBlock1 is not int dist ||
            spec.FlagsInSaveBlock1 is not int flagsIn ||
            spec.HasPokemonFlag is not int probe ||
            otName.Length < 7)
            return null;

        for (var at = 0; at + 0x0e <= mem.Length; at += 2)
        {
            if (BinaryPrimitives.ReadUInt32LittleEndian(mem[(at + 0x0a)..]) != otId) continue;
            var same = true;
            for (var i = 0; i < 7; i++)
            {
                if (mem[at + i] != otName[i])
                {
                    same = false;
                    break;
                }
            }
            if (!same) continue;
            var flags = at + dist + flagsIn;
            if (flags < 0 || flags + (probe >> 3) >= mem.Length || !FlagSet(mem[flags..], probe)) continue;
            return ((uint)(baseAddress + at + dist), (uint)(baseAddress + at));
        }
        return null;
    }

    public static bool[]? Gen4RecordBadges(ReadOnlySpan<byte> record)
    {
        if (record.Length <= 0x1a) return null;
        var badges = record[0x1a];
        return Enumerable.Range(0, 8).Select(i => (badges & (1 << i)) != 0).ToArray();
    }

    public static (bool[] Badges, int RecordOffset)? FindGen4TrainerRecord(ReadOnlySpan<byte> mem, string? playerId)
    {
        if (string.IsNullOrEmpty(playerId) || playerId.Length != 8) return null;
        if (!uint.TryParse(playerId[..4], System.Globalization.NumberStyles.HexNumber, null, out var tid) ||
            !uint.TryParse(playerId[4..], System.Globalization.NumberStyles.HexNumber, null, out var sid))
            return null;

        var id = (sid << 16) | tid;
        Span<ushort> words = stackalloc ushort[8];
        for (var at = 0x10; at + 0x1c <= mem.Length; at += 4)
        {
            if (BinaryPrimitives.ReadUInt32LittleEndian(mem[at..]) != id) continue;
            for (var i = 0; i < 8; i++)
                words[i] = BinaryPrimitives.ReadUInt16LittleEndian(mem[(at - 0x10 + i * 2)..]);
            var name = CharMaps.DecodeGen4(words);
            if (string.IsNullOrEmpty(name)) continue;
            var badges = Gen4RecordBadges(mem[(at - 0x10)..]);
            if (badges is not null)
                return (badges, at - 0x10);
        }
        return null;
    }

    public static int? BattleSpan(string engine) => engine switch
    {
        "frlg" or "rs" => 0x2a6 + 1,
        "e" => 0x2b6 + 1,
        _ => null
    };

    private static string? StatusOf(uint word)
    {
        if ((word & 0x7u) != 0) return "sleep";
        if ((word & 0x88u) != 0) return "poison";
        if ((word & 0x10u) != 0) return "burn";
        if ((word & 0x20u) != 0) return "freeze";
        if ((word & 0x40u) != 0) return "paralysis";
        return null;
    }

    public static uint? FindBattleMons(ReadOnlySpan<byte> mem, uint baseAddress, IReadOnlyCollection<uint> enemyPids, IReadOnlyCollection<uint> playerPids)
    {
        if (enemyPids.Count == 0 || playerPids.Count == 0) return null;
        var enemySet = enemyPids.ToHashSet();
        var playerSet = playerPids.ToHashSet();
        for (var at = BattleMonSize; at + BattleMonSize <= mem.Length; at += 4)
        {
            if (!enemySet.Contains(BinaryPrimitives.ReadUInt32LittleEndian(mem[(at + 0x48)..]))) continue;
            if (playerSet.Contains(BinaryPrimitives.ReadUInt32LittleEndian(mem[(at - BattleMonSize + 0x48)..])))
                return (uint)(baseAddress + at - BattleMonSize);
        }
        return null;
    }

    public static BattleOpponent? ReadOpponent(ReadOnlySpan<byte> battle, string engine, IReadOnlyCollection<uint> enemyPids, uint playerId, IReadOnlyDictionary<string, int>? gen3Map)
    {
        var span = BattleSpan(engine);
        if (span is null) return null;
        var offset = span.Value - 1;
        if (battle.Length <= offset || battle[offset] != 0) return null;

        const int at = BattleMonSize;
        if (at + BattleMonSize > battle.Length) return null;
        var pid = BinaryPrimitives.ReadUInt32LittleEndian(battle[(at + 0x48)..]);
        if (!enemyPids.Contains(pid)) return null;

        var species = Gen3National(BinaryPrimitives.ReadUInt16LittleEndian(battle[(at + 0x00)..]), gen3Map);
        if (species is null) return null;

        return new BattleOpponent(
            Pid: pid,
            Battle: string.Join(".", enemyPids.OrderBy(p => p).Select(p => $"{p:x}")),
            Species: species.Value,
            Level: battle[at + 0x2a],
            Hp: BinaryPrimitives.ReadUInt16LittleEndian(battle[(at + 0x28)..]),
            MaxHp: BinaryPrimitives.ReadUInt16LittleEndian(battle[(at + 0x2c)..]),
            Status: StatusOf(BinaryPrimitives.ReadUInt32LittleEndian(battle[(at + 0x4c)..])),
            Wild: BinaryPrimitives.ReadUInt32LittleEndian(battle[(at + 0x54)..]) == playerId
        );
    }

    public static uint Gen4OtId(string playerId)
    {
        var tid = uint.Parse(playerId[..4], System.Globalization.NumberStyles.HexNumber);
        var sid = uint.Parse(playerId[4..8], System.Globalization.NumberStyles.HexNumber);
        return (sid << 16) | tid;
    }

    private static bool Gen4BattleMonOk(ReadOnlySpan<byte> mem, int at)
    {
        var species = BinaryPrimitives.ReadUInt16LittleEndian(mem[(at + 0x00)..]);
        var level = mem[at + 0x34];
        var hp = BinaryPrimitives.ReadInt32LittleEndian(mem[(at + 0x4c)..]);
        var maxHp = BinaryPrimitives.ReadUInt32LittleEndian(mem[(at + 0x50)..]);
        var pid = BinaryPrimitives.ReadUInt32LittleEndian(mem[(at + 0x68)..]);
        return species is >= 1 and <= 493 && level is >= 1 and <= 100 && maxHp is > 0 and < 1000 && hp >= 0 && hp <= maxHp && pid != 0;
    }

    private static bool Gen4BattleAt(ReadOnlySpan<byte> mem, int at, HashSet<uint> playerPids, uint otId) =>
        playerPids.Contains(BinaryPrimitives.ReadUInt32LittleEndian(mem[(at + 0x68)..])) &&
        BinaryPrimitives.ReadUInt32LittleEndian(mem[(at + 0x74)..]) == otId &&
        Gen4BattleMonOk(mem, at) &&
        Gen4BattleMonOk(mem, at + Gen4BattleMonSize);

    public static uint? FindGen4BattleMons(ReadOnlySpan<byte> mem, uint baseAddress, IReadOnlyCollection<uint> playerPids, uint otId)
    {
        if (playerPids.Count == 0) return null;
        var playerSet = playerPids.ToHashSet();
        for (var at = 0; at + 2 * Gen4BattleMonSize <= mem.Length; at += 4)
        {
            if (Gen4BattleAt(mem, at, playerSet, otId))
                return (uint)(baseAddress + at);
        }
        return null;
    }

    public static BattleOpponent? ReadGen4Opponent(ReadOnlySpan<byte> battle, IReadOnlyCollection<uint> playerPids, uint otId, IReadOnlyCollection<uint>? enemyPids)
    {
        if (battle.Length < 2 * Gen4BattleMonSize) return null;
        var playerSet = playerPids.ToHashSet();
        if (!Gen4BattleAt(battle, 0, playerSet, otId)) return null;

        const int at = Gen4BattleMonSize;
        var pid = BinaryPrimitives.ReadUInt32LittleEndian(battle[(at + 0x68)..]);
        var team = enemyPids is not null && enemyPids.Contains(pid) ? enemyPids : [pid];

        return new BattleOpponent(
            Pid: pid,
            Battle: string.Join(".", team.OrderBy(p => p).Select(p => $"{p:x}")),
            Species: BinaryPrimitives.ReadUInt16LittleEndian(battle[(at + 0x00)..]),
            Level: battle[at + 0x34],
            Hp: BinaryPrimitives.ReadInt32LittleEndian(battle[(at + 0x4c)..]),
            MaxHp: (int)BinaryPrimitives.ReadUInt32LittleEndian(battle[(at + 0x50)..]),
            Status: StatusOf(BinaryPrimitives.ReadUInt32LittleEndian(battle[(at + 0x6c)..])),
            Wild: BinaryPrimitives.ReadUInt32LittleEndian(battle[(at + 0x74)..]) == otId
        );
    }
}
