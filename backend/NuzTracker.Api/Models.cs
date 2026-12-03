namespace NuzTracker.Api;

public sealed class Run
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..12];
    public string Name { get; set; } = "New Nuzlocke";
    public string PackId { get; set; } = "";
    public string GameVersion { get; set; } = "E";
    public string GameTitle { get; set; } = "Pokémon Emerald";
    public int Generation { get; set; } = 3;
    public string TrainerName { get; set; } = "";
    public int BadgesCount { get; set; }
    public string PlayTime { get; set; } = "0:00";
    public string Outcome { get; set; } = "Active"; // Active | Won | Lost
    public DateTimeOffset? WonAt { get; set; }
    public DateTimeOffset? LostAt { get; set; }
    public bool IsRandomized { get; set; }
    public bool FreeTeamMode { get; set; }
    public string HouseRulesMarkdown { get; set; } = "";
    public string? WatchedSavePath { get; set; }
    public string? LastSaveHash { get; set; }
    public DateTimeOffset? LastSyncedAt { get; set; }
    public Ruleset Ruleset { get; set; } = new();
    public List<TrackedPokemon> Pokemon { get; set; } = [];
    public List<RouteEncounter> Encounters { get; set; } = [];
    public List<DiffEvent> DiffEvents { get; set; } = [];
    public List<string> DeadOrder { get; set; } = [];
    public Dictionary<string, string> BossNotes { get; set; } = [];
    public List<DefeatedBossRecord> DefeatedBosses { get; set; } = [];
    public List<string> BeatenTrainers { get; set; } = [];
    public List<int> EncounterOrder { get; set; } = [];
    public List<int> HiddenRouteIds { get; set; } = [];
    public string? OverlayKey { get; set; }
    public OverlayConfig Overlay { get; set; } = new();
    public EmulatorSyncConfig SyncConfig { get; set; } = new();
    public List<RunTimelineEvent> Timeline { get; set; } = [];
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
    public DateTimeOffset UpdatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class DefeatedBossRecord
{
    public string BossId { get; set; } = "";
    public int? LevelCapId { get; set; }
    public string Name { get; set; } = "";
    public int? LevelCap { get; set; }
    public string? BadgeName { get; set; }
    public DateTimeOffset DefeatedAt { get; set; } = DateTimeOffset.UtcNow;
    public List<TeamSnapshotEntry> TeamSnapshot { get; set; } = [];
}

public sealed class TeamSnapshotEntry
{
    public int SpeciesId { get; set; }
    public string SpeciesName { get; set; } = "";
    public string Nickname { get; set; } = "";
    public int Level { get; set; }
    public bool IsShiny { get; set; }
    public int? FusionBodySpeciesId { get; set; }
    public string? FusionBodySpeciesName { get; set; }
}

public sealed class OverlayConfig
{
    public int? Attempt { get; set; }
    public int? Best { get; set; }
}

public sealed class SyncPolicy
{
    public string Catches { get; set; } = "auto"; // auto | propose | off
    public string Badges { get; set; } = "auto";  // auto | propose | off
    public string Deaths { get; set; } = "propose"; // auto | propose | off
}

public sealed class EmulatorSyncConfig
{
    public bool Enabled { get; set; }
    public string Mode { get; set; } = "none"; // none | retroarch | lua
    public string Host { get; set; } = "127.0.0.1";
    public int Port { get; set; } = 55355;
    public string? PairCode { get; set; }
    public SyncPolicy Policy { get; set; } = new();
    public Dictionary<string, string> LastTakenNicknames { get; set; } = [];
    public List<string> DismissedSyncKeys { get; set; } = [];
}

public sealed class RunTimelineEvent
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..12];
    public string EventType { get; set; } = "";
    public string Message { get; set; } = "";
    public string? PokemonId { get; set; }
    public int? SpeciesId { get; set; }
    public string? SpeciesName { get; set; }
    public string? Nickname { get; set; }
    public string? LocationName { get; set; }
    public string? BossId { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class RulePreset
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..12];
    public string Name { get; set; } = "";
    public Ruleset Ruleset { get; set; } = new();
    public string HouseRulesMarkdown { get; set; } = "";
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class Ruleset
{
    public string Mode { get; set; } = "Hardcore"; // Standard | Hardcore | Custom
    public bool DupesClause { get; set; } = true;
    public bool ShinyClause { get; set; } = true;
    public bool LevelCaps { get; set; } = true;
    public bool LevelCapsGymsAndLeagueOnly { get; set; } = true;
    public int TeamCapDistance { get; set; }
    public bool IncludeKanto { get; set; }
    public bool StaticClauseExempt { get; set; } = true;
    public bool BlindFlight { get; set; }
    public bool BlindFlightLocked { get; set; }
    public bool BlindFlightHideTypes { get; set; }
    public bool RandomizerImpossibleEvos { get; set; }
    public bool RandomizerEasierEvos { get; set; }
    public bool RandomizerRemoveTimeEvos { get; set; }
    public bool FuseEverything { get; set; }
    public int? GraveyardBoxIndex { get; set; }
    public string? LevelUpVersionOverride { get; set; }
    public string? TmVersionOverride { get; set; }
    public int? MaxLives { get; set; } = 10;
}

public sealed class TrackedPokemon
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..12];
    public string Fingerprint { get; set; } = "";
    public string? GameKey { get; set; }
    public int? RouteId { get; set; }
    public bool IsStatic { get; set; }
    public int SpeciesId { get; set; }
    public string SpeciesName { get; set; } = "";
    public string Nickname { get; set; } = "";
    public byte Form { get; set; }
    public int Level { get; set; }
    public int CurrentHp { get; set; }
    public int MaxHp { get; set; }
    public string Status { get; set; } = "Boxed"; // Party | Boxed | Dead | Released
    public int? BoxIndex { get; set; }
    public int SlotIndex { get; set; }
    public int MetLocationId { get; set; }
    public string MetLocationName { get; set; } = "";
    public string Nature { get; set; } = "";
    public string Ability { get; set; } = "";
    public string? HeldItem { get; set; }
    public string[] Moves { get; set; } = [];
    public int[] Ivs { get; set; } = new int[6]; // HP, Atk, Def, SpA, SpD, Spe
    public int[] Evs { get; set; } = new int[6];
    public string[] Types { get; set; } = [];
    public bool IsShiny { get; set; }
    public string Gender { get; set; } = "Genderless"; // Male | Female | Genderless
    public string Ball { get; set; } = "Poké Ball";
    public string EvolutionLineKey { get; set; } = "";
    public int? FusionBodySpeciesId { get; set; }
    public string? FusionBodySpeciesName { get; set; }
    public string? DeathCause { get; set; }
    public string? DeathLocation { get; set; }
    public int? DeathNextBossCapId { get; set; }
    public string? DeathNextBossName { get; set; }
    public DateTimeOffset? DiedAt { get; set; }
}

public sealed class RouteEncounter
{
    public int LocationId { get; set; }
    public string LocationName { get; set; } = "";
    public string RouteType { get; set; } = "route"; // route | static
    public bool IsPostgame { get; set; }
    public string? Region { get; set; }
    public string Status { get; set; } = "Pending"; // Pending | Caught | Missed | Fled | Killed | Gift | Static | Shiny | Skipped
    public string? TrackedPokemonId { get; set; }
    public int? CaughtSpeciesId { get; set; }
    public string? CaughtSpeciesName { get; set; }
    public int? FusionBodySpeciesId { get; set; }
    public bool IsShiny { get; set; }
    public DateTimeOffset? CaughtAt { get; set; }
    public string? Notes { get; set; }
}

public sealed class DiffEvent
{
    public string Id { get; set; } = Guid.NewGuid().ToString("N")[..12];
    public string EventType { get; set; } = ""; // FaintDetected | PokemonMissing | MovedToGraveBox | NewCatchDetected | EvolutionDetected | LevelCapWarning | BadgesUpdated | RunWipeDetected | ProposeCatch | ProposeBadge
    public string Message { get; set; } = "";
    public string? PokemonId { get; set; }
    public string? SpeciesName { get; set; }
    public string? Nickname { get; set; }
    public int? LocationId { get; set; }
    public string? LocationName { get; set; }
    public int? SpeciesId { get; set; }
    public bool IsShiny { get; set; }
    public string? BossId { get; set; }
    public List<int>? CandidateRouteIds { get; set; }
    public string? SyncKey { get; set; }
    public bool IsDupe { get; set; }
    public bool RequiresAction { get; set; }
    public bool IsResolved { get; set; }
    public DateTimeOffset CreatedAt { get; set; } = DateTimeOffset.UtcNow;
}

public sealed class ParsedSave
{
    public string GameVersion { get; set; } = "";
    public string GameTitle { get; set; } = "";
    public int Generation { get; set; }
    public string TrainerName { get; set; } = "";
    public int BadgesCount { get; set; }
    public string PlayTime { get; set; } = "0:00";
    public string FileHash { get; set; } = "";
    public List<ParsedPokemon> Pokemon { get; set; } = [];
    public List<(int LocationId, string LocationName)> Locations { get; set; } = [];
}

public sealed class ParsedPokemon
{
    public string Fingerprint { get; set; } = "";
    public string? GameKey { get; set; }
    public int SpeciesId { get; set; }
    public string SpeciesName { get; set; } = "";
    public string Nickname { get; set; } = "";
    public byte Form { get; set; }
    public int Level { get; set; }
    public int CurrentHp { get; set; }
    public int MaxHp { get; set; }
    public bool IsParty { get; set; }
    public int? BoxIndex { get; set; }
    public int SlotIndex { get; set; }
    public int MetLocationId { get; set; }
    public string MetLocationName { get; set; } = "";
    public string Nature { get; set; } = "";
    public string Ability { get; set; } = "";
    public string? HeldItem { get; set; }
    public string[] Moves { get; set; } = [];
    public int[] Ivs { get; set; } = new int[6];
    public int[] Evs { get; set; } = new int[6];
    public string[] Types { get; set; } = [];
    public bool IsShiny { get; set; }
    public string Gender { get; set; } = "Genderless";
    public string Ball { get; set; } = "Poké Ball";
    public string EvolutionLineKey { get; set; } = "";
}

public sealed class GamePack
{
    public string Key { get; set; } = "";
    public string Title { get; set; } = "";
    public int Generation { get; set; }
    public string[] Versions { get; set; } = [];
    public List<BossFight> Bosses { get; set; } = [];
    public List<ItemGuideEntry> Guides { get; set; } = [];
}

public sealed class ItemGuideEntry
{
    public string Category { get; set; } = "HM / MO"; // HM / MO | Held Item | Evolution | Key Item
    public string Name { get; set; } = "";
    public string Location { get; set; } = "";
    public string Notes { get; set; } = "";
}

public sealed class BossFight
{
    public string Id { get; set; } = "";
    public string Name { get; set; } = "";
    public string Title { get; set; } = "";
    public string Category { get; set; } = "Gym"; // Gym | Evil Team | Rival | Elite Four | Champion
    public int BadgeIndex { get; set; }
    public int LevelCap { get; set; }
    public List<BossPokemon> Team { get; set; } = [];
}

public sealed class BossPokemon
{
    public string Species { get; set; } = "";
    public int Level { get; set; }
    public string Ability { get; set; } = "";
    public string? Item { get; set; }
    public string[] Moves { get; set; } = [];
}

public sealed class TypeCoverageResult
{
    public int Generation { get; set; }
    public List<TypeRow> Defensive { get; set; } = [];
    public List<OffensiveTypeRow> Offensive { get; set; } = [];
}

public sealed class TypeRow
{
    public string Type { get; set; } = "";
    public int Weak4x { get; set; }
    public int Weak2x { get; set; }
    public int Neutral { get; set; }
    public int ResistHalf { get; set; }
    public int ResistQuarter { get; set; }
    public int Immune { get; set; }
    public int NetScore { get; set; }
    public List<TypeCoverageMember> Members { get; set; } = [];
}

public sealed record TypeCoverageMember(string PokemonId, double Multiplier);

public sealed class OffensiveTypeRow
{
    public string Type { get; set; } = "";
    public int SuperEffectiveCount { get; set; }
}
