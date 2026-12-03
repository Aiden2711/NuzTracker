using System.Collections.Frozen;

namespace NuzTracker.Api.Sync;

public sealed record MemoryRegion(uint BaseAddress, int Length);

public sealed record BadgeFlagSpec(
    int FlagsFromParty,
    int FirstFlag,
    int Count,
    int? TrainerFlags = null,
    int? SaveBlock2ToSaveBlock1 = null,
    int? FlagsInSaveBlock1 = null,
    int? HasPokemonFlag = null
);

public sealed record EmulatorProfile(
    string Engine,
    int Generation,
    MemoryRegion[] Regions,
    bool PlayerPartyFirst,
    BadgeFlagSpec? BadgeFlags,
    string? Language
);

public static class EmulatorProfiles
{
    private static readonly MemoryRegion Ewram = new(0x02000000u, 0x40000);
    private static readonly MemoryRegion Iwram = new(0x03000000u, 0x8000);
    private static readonly MemoryRegion DsMain = new(0x02000000u, 0x400000);

    private const int SavePartyRse = 0x238;
    private const int SavePartyFrlg = 0x38;

    private static readonly BadgeFlagSpec RsBadges = new(0x1220 - SavePartyRse, 0x807, 8, 0x500, 0x890, 0x1220, 0x800);
    private static readonly BadgeFlagSpec EBadges = new(0x1270 - SavePartyRse, 0x867, 8, 0x500, 0xfac, 0x1270, 0x860);
    private static readonly BadgeFlagSpec FrlgBadges = new(0x0ee0 - SavePartyFrlg, 0x820, 8, 0x500, 0xfa4, 0x0ee0, 0x828);

    private static readonly FrozenDictionary<string, EmulatorProfile> ProfilesByCode3 = new Dictionary<string, EmulatorProfile>(StringComparer.Ordinal)
    {
        ["AXV"] = new("rs", 3, [Iwram, Ewram], true, RsBadges, null),
        ["AXP"] = new("rs", 3, [Iwram, Ewram], true, RsBadges, null),
        ["BPE"] = new("e", 3, [Ewram], true, EBadges, null),
        ["BPR"] = new("frlg", 3, [Ewram], false, FrlgBadges, null),
        ["BPG"] = new("frlg", 3, [Ewram], false, FrlgBadges, null),
        ["ADA"] = new("dp", 4, [DsMain], true, null, null),
        ["APA"] = new("dp", 4, [DsMain], true, null, null),
        ["CPU"] = new("pt", 4, [DsMain], true, null, null),
        ["IPK"] = new("hgss", 4, [DsMain], true, null, null),
        ["IPG"] = new("hgss", 4, [DsMain], true, null, null),
    }.ToFrozenDictionary();

    public static readonly FrozenDictionary<char, string> Languages = new Dictionary<char, string>
    {
        ['E'] = "en",
        ['D'] = "de",
        ['F'] = "fr",
        ['I'] = "it",
        ['S'] = "es",
        ['J'] = "ja",
        ['K'] = "ko",
        ['P'] = "en"
    }.ToFrozenDictionary();

    public static readonly FrozenDictionary<int, uint> GameCodeAddress = new Dictionary<int, uint>
    {
        [3] = 0x080000acu,
        [4] = 0x027ffe0cu
    }.ToFrozenDictionary();

    public static readonly FrozenDictionary<string, string[]> PacksByEngine = new Dictionary<string, string[]>(StringComparer.Ordinal)
    {
        ["rs"] = ["ruby", "sapphire", "rising-ruby", "sinking-sapphire"],
        ["e"] = ["emerald", "emerald-kaizo", "blazing-emerald", "blazing-emerald-v1-6", "inclement-emerald", "run-and-bun"],
        ["frlg"] = ["firered", "radical-red", "unbound"],
        ["dp"] = ["diamond-pearl"],
        ["pt"] = ["platinum", "renegade-platinum", "platinum-kaizo"],
        ["hgss"] = ["heartgold", "soulsilver", "sacred-gold", "storm-silver"]
    }.ToFrozenDictionary();

    private static readonly FrozenDictionary<string, (string De, string En)> EngineNames = new Dictionary<string, (string, string)>(StringComparer.Ordinal)
    {
        ["rs"] = ("Rubin/Saphir", "Ruby/Sapphire"),
        ["e"] = ("Smaragd", "Emerald"),
        ["frlg"] = ("Feuerrot/Blattgrün", "FireRed/LeafGreen"),
        ["dp"] = ("Diamant/Perl", "Diamond/Pearl"),
        ["pt"] = ("Platin", "Platinum"),
        ["hgss"] = ("HeartGold/SoulSilver", "HeartGold/SoulSilver")
    }.ToFrozenDictionary();

    public static EmulatorProfile? ProfileFor(string? gameCode)
    {
        if (string.IsNullOrEmpty(gameCode) || gameCode.Length != 4) return null;
        foreach (var ch in gameCode)
        {
            if (!char.IsAsciiLetterUpper(ch) && !char.IsAsciiDigit(ch))
                return null;
        }
        if (!ProfilesByCode3.TryGetValue(gameCode[..3], out var baseProfile))
            return null;
        var lang = Languages.TryGetValue(gameCode[3], out var l) ? l : null;
        return baseProfile with { Language = lang };
    }

    public static string GameLabel(string gameCode, string lang = "en")
    {
        var profile = ProfileFor(gameCode);
        if (profile is null || !EngineNames.TryGetValue(profile.Engine, out var names))
            return gameCode;
        var title = string.Equals(lang, "de", StringComparison.OrdinalIgnoreCase) ? names.De : names.En;
        var regionTag = gameCode[3] == 'D' ? "DE" : (profile.Language ?? "?").ToUpperInvariant();
        return $"{title} ({regionTag})";
    }
}

public static class CharMaps
{
    public const byte Gen3Terminator = 0xff;
    public const ushort Gen4Terminator = 0xffff;

    private static readonly FrozenDictionary<byte, string> Gen3Table;
    private static readonly FrozenDictionary<string, byte> Gen3Reverse;
    private static readonly FrozenDictionary<ushort, string> Gen4Table;
    private static readonly FrozenDictionary<string, ushort> Gen4Reverse;

    static CharMaps()
    {
        var g3 = new Dictionary<byte, string> { [0x00] = " " };
        const string digits = "0123456789";
        for (var i = 0; i < digits.Length; i++) g3[(byte)(0xa1 + i)] = digits[i].ToString();
        const string upper = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
        for (var i = 0; i < upper.Length; i++) g3[(byte)(0xbb + i)] = upper[i].ToString();
        const string lower = "abcdefghijklmnopqrstuvwxyz";
        for (var i = 0; i < lower.Length; i++) g3[(byte)(0xd5 + i)] = lower[i].ToString();

        var g3Extra = new Dictionary<byte, string>
        {
            [0x01] = "À", [0x02] = "Á", [0x03] = "Â", [0x04] = "Ç", [0x05] = "È", [0x06] = "É", [0x07] = "Ê", [0x08] = "Ë", [0x09] = "Ì", [0x0b] = "Î",
            [0x0c] = "Ï", [0x0d] = "Ò", [0x0e] = "Ó", [0x0f] = "Ô", [0x10] = "Œ", [0x11] = "Ù", [0x12] = "Ú", [0x13] = "Û", [0x14] = "Ñ", [0x15] = "ß",
            [0x16] = "à", [0x17] = "á", [0x19] = "ç", [0x1a] = "è", [0x1b] = "é", [0x1c] = "ê", [0x1d] = "ë", [0x1e] = "ì", [0x20] = "î", [0x21] = "ï",
            [0x22] = "ò", [0x23] = "ó", [0x24] = "ô", [0x25] = "œ", [0x26] = "ù", [0x27] = "ú", [0x28] = "û", [0x29] = "ñ", [0x2d] = "&", [0x2e] = "+",
            [0x35] = "=", [0x36] = ";", [0x5a] = "Í", [0x5b] = "%", [0x5c] = "(", [0x5d] = ")", [0x68] = "â", [0x6f] = "í",
            [0xab] = "!", [0xac] = "?", [0xad] = ".", [0xae] = "-", [0xb0] = "…", [0xb1] = "“", [0xb2] = "”", [0xb3] = "‘", [0xb4] = "'", [0xb5] = "♂",
            [0xb6] = "♀", [0xb8] = ",", [0xba] = "/", [0xf0] = ":", [0xf1] = "Ä", [0xf2] = "Ö", [0xf3] = "Ü", [0xf4] = "ä", [0xf5] = "ö", [0xf6] = "ü"
        };
        foreach (var (k, v) in g3Extra) g3[k] = v;

        Gen3Table = g3.ToFrozenDictionary();
        var g3Rev = new Dictionary<string, byte>(StringComparer.Ordinal);
        foreach (var (k, v) in g3) g3Rev[v] = k;
        Gen3Reverse = g3Rev.ToFrozenDictionary();

        var g4 = new Dictionary<ushort, string> { [0x01de] = " " };
        for (var i = 0; i < digits.Length; i++) g4[(ushort)(0x0121 + i)] = digits[i].ToString();
        for (var i = 0; i < upper.Length; i++) g4[(ushort)(0x012b + i)] = upper[i].ToString();
        for (var i = 0; i < lower.Length; i++) g4[(ushort)(0x0145 + i)] = lower[i].ToString();
        const string latin = "ÀÁÂÃÄÅÆÇÈÉÊËÌÍÎÏÐÑÒÓÔÕÖ×ØÙÚÛÜÝÞßàáâãäåæçèéêëìíîïðñòóôõö÷øùúûüýþÿŒœŞşªº";
        for (var i = 0; i < latin.Length; i++) g4[(ushort)(0x015f + i)] = latin[i].ToString();

        var g4Extra = new Dictionary<ushort, string>
        {
            [0x01ab] = "!", [0x01ac] = "?", [0x01ad] = ",", [0x01ae] = ".", [0x01af] = "…", [0x01b0] = "·", [0x01b1] = "/", [0x01b2] = "‘", [0x01b3] = "’",
            [0x01b4] = "“", [0x01b5] = "”", [0x01b6] = "„", [0x01b7] = "«", [0x01b8] = "»", [0x01b9] = "(", [0x01ba] = ")", [0x01bb] = "♂", [0x01bc] = "♀",
            [0x01bd] = "+", [0x01be] = "-", [0x01bf] = "*", [0x01c0] = "#", [0x01c1] = "=", [0x01c2] = "&", [0x01c3] = "~", [0x01c4] = ":", [0x01c5] = ";",
            [0x01d0] = "@", [0x01d2] = "%", [0x01e8] = "°"
        };
        foreach (var (k, v) in g4Extra) g4[k] = v;

        Gen4Table = g4.ToFrozenDictionary();
        var g4Rev = new Dictionary<string, ushort>(StringComparer.Ordinal);
        foreach (var (k, v) in g4) g4Rev[v] = k;
        Gen4Reverse = g4Rev.ToFrozenDictionary();
    }

    public static string? DecodeGen3(ReadOnlySpan<byte> bytes)
    {
        var sb = new System.Text.StringBuilder(bytes.Length);
        foreach (var b in bytes)
        {
            if (b == Gen3Terminator) break;
            if (!Gen3Table.TryGetValue(b, out var ch)) return null;
            sb.Append(ch);
        }
        return sb.ToString();
    }

    public static byte[] EncodeGen3(string text, int length)
    {
        var result = new byte[length];
        Array.Fill(result, Gen3Terminator);
        var i = 0;
        foreach (var rune in text.EnumerateRunes())
        {
            if (i >= length) break;
            result[i++] = Gen3Reverse.TryGetValue(rune.ToString(), out var code) ? code : (byte)0;
        }
        return result;
    }

    public static string? DecodeGen4(ReadOnlySpan<ushort> words)
    {
        var sb = new System.Text.StringBuilder(words.Length);
        foreach (var w in words)
        {
            if (w == Gen4Terminator) break;
            if (!Gen4Table.TryGetValue(w, out var ch)) return null;
            sb.Append(ch);
        }
        return sb.ToString();
    }

    public static ushort[] EncodeGen4(string text, int length)
    {
        var result = new ushort[length];
        Array.Fill(result, Gen4Terminator);
        var i = 0;
        foreach (var rune in text.EnumerateRunes())
        {
            if (i >= Math.Max(0, length - 1)) break;
            result[i++] = Gen4Reverse.TryGetValue(rune.ToString(), out var code) ? code : (ushort)0x01de;
        }
        return result;
    }
}
