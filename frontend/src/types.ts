export type RulesetMode = 'Standard' | 'Hardcore' | 'Custom';
export type PokemonStatus = 'Party' | 'Boxed' | 'Dead' | 'Released';
export type EncounterStatus = 'Pending' | 'Caught' | 'Missed' | 'Fled' | 'Killed' | 'Gift' | 'Static' | 'Shiny' | 'Skipped';
export type RunOutcome = 'Active' | 'Won' | 'Lost';
export type SyncMode = 'auto' | 'propose' | 'off';

export interface Ruleset {
  mode: RulesetMode;
  dupesClause: boolean;
  shinyClause: boolean;
  levelCaps: boolean;
  levelCapsGymsAndLeagueOnly?: boolean;
  teamCapDistance?: number;
  includeKanto?: boolean;
  staticClauseExempt?: boolean;
  blindFlight?: boolean;
  blindFlightLocked?: boolean;
  blindFlightHideTypes?: boolean;
  randomizerImpossibleEvos?: boolean;
  randomizerEasierEvos?: boolean;
  randomizerRemoveTimeEvos?: boolean;
  fuseEverything?: boolean;
  graveyardBoxIndex: number | null;
  levelUpVersionOverride?: string | null;
  tmVersionOverride?: string | null;
  maxLives?: number | null;
}

export interface TrackedPokemon {
  id: string;
  fingerprint: string;
  gameKey?: string | null;
  routeId?: number | null;
  isStatic?: boolean;
  speciesId: number;
  speciesName: string;
  nickname: string;
  form: number;
  level: number;
  currentHp: number;
  maxHp: number;
  status: PokemonStatus;
  boxIndex: number | null;
  slotIndex: number;
  metLocationId: number;
  metLocationName: string;
  nature: string;
  ability: string;
  heldItem: string | null;
  moves: string[];
  ivs: number[];
  evs: number[];
  types: string[];
  isShiny: boolean;
  gender: string;
  ball: string;
  evolutionLineKey: string;
  fusionBodySpeciesId?: number | null;
  fusionBodySpeciesName?: string | null;
  deathCause: string | null;
  deathLocation: string | null;
  deathNextBossCapId?: number | null;
  deathNextBossName?: string | null;
  diedAt: string | null;
}

export interface RouteEncounter {
  locationId: number;
  locationName: string;
  routeType?: 'route' | 'static';
  isPostgame?: boolean;
  region?: string | null;
  status: EncounterStatus;
  trackedPokemonId: string | null;
  caughtSpeciesId?: number | null;
  caughtSpeciesName?: string | null;
  fusionBodySpeciesId?: number | null;
  isShiny?: boolean;
  caughtAt?: string | null;
  notes: string | null;
}

export interface DiffEvent {
  id: string;
  eventType: string;
  message: string;
  pokemonId: string | null;
  speciesName: string | null;
  nickname: string | null;
  locationId: number | null;
  locationName: string | null;
  speciesId?: number | null;
  isShiny?: boolean;
  bossId?: string | null;
  candidateRouteIds?: number[] | null;
  syncKey?: string | null;
  isDupe: boolean;
  requiresAction: boolean;
  isResolved: boolean;
  createdAt: string;
}

export interface TeamSnapshotEntry {
  speciesId: number;
  speciesName: string;
  nickname: string;
  level: number;
  isShiny: boolean;
  fusionBodySpeciesId?: number | null;
  fusionBodySpeciesName?: string | null;
}

export interface DefeatedBossRecord {
  bossId: string;
  levelCapId?: number | null;
  name: string;
  levelCap?: number | null;
  badgeName?: string | null;
  defeatedAt: string;
  teamSnapshot: TeamSnapshotEntry[];
}

export interface OverlayConfig {
  attempt: number | null;
  best: number | null;
}

export interface SyncPolicy {
  catches: SyncMode;
  badges: SyncMode;
  deaths: SyncMode;
}

export interface EmulatorSyncConfig {
  enabled: boolean;
  mode: 'none' | 'retroarch' | 'lua';
  host: string;
  port: number;
  pairCode?: string | null;
  policy: SyncPolicy;
  lastTakenNicknames: Record<string, string>;
  dismissedSyncKeys: string[];
}

export interface RunTimelineEvent {
  id: string;
  eventType: string;
  message: string;
  pokemonId?: string | null;
  speciesId?: number | null;
  speciesName?: string | null;
  nickname?: string | null;
  locationName?: string | null;
  bossId?: string | null;
  createdAt: string;
}

export interface RulePreset {
  id: string;
  name: string;
  ruleset: Ruleset;
  houseRulesMarkdown: string;
  createdAt: string;
}

export interface Run {
  id: string;
  name: string;
  packId?: string;
  gameVersion: string;
  gameTitle: string;
  generation: number;
  trainerName: string;
  badgesCount: number;
  playTime: string;
  outcome?: RunOutcome;
  wonAt?: string | null;
  lostAt?: string | null;
  isRandomized?: boolean;
  freeTeamMode?: boolean;
  houseRulesMarkdown?: string;
  watchedSavePath: string | null;
  lastSaveHash: string | null;
  lastSyncedAt: string | null;
  ruleset: Ruleset;
  pokemon: TrackedPokemon[];
  encounters: RouteEncounter[];
  diffEvents: DiffEvent[];
  deadOrder: string[];
  bossNotes: Record<string, string>;
  defeatedBosses?: DefeatedBossRecord[];
  beatenTrainers?: string[];
  encounterOrder?: number[];
  hiddenRouteIds?: number[];
  overlayKey?: string | null;
  overlay?: OverlayConfig;
  syncConfig?: EmulatorSyncConfig;
  timeline?: RunTimelineEvent[];
  createdAt: string;
  updatedAt: string;
}

export interface BossPokemon {
  species: string;
  level: number;
  ability: string;
  item: string | null;
  moves: string[];
}

export interface BossFight {
  id: string;
  name: string;
  title: string;
  category?: string;
  badgeIndex: number;
  levelCap: number;
  team: BossPokemon[];
}

export interface ItemGuideEntry {
  category: string;
  name: string;
  location: string;
  notes: string;
}

export interface GuidesResponse {
  hasPack: boolean;
  gameTitle: string;
  guides: ItemGuideEntry[];
}

export interface MatchupMonRef {
  id: string;
  displayName: string;
  level: number;
  estimatedSpeed: number;
  multiplier: number;
}

export interface BossMonMatchup {
  species: string;
  speciesId: number;
  level: number;
  types: string[];
  estimatedSpeed: number;
  offensiveAnswers: MatchupMonRef[];
  defensiveChecks: MatchupMonRef[];
  threatened: MatchupMonRef[];
  outspeedsBy: string[];
}

export interface BossMatchupResult {
  bossId: string;
  bossName: string;
  readinessScore: number;
  warnings: string[];
  breakdown: BossMonMatchup[];
}

export interface WildEncounterSlot {
  speciesId: number;
  speciesName: string;
  method: string;
  minLevel: number;
  maxLevel: number;
  evolutionLineKey: string;
}

export interface RouteEncounterTable {
  locationId: number;
  locationName: string;
  slots: WildEncounterSlot[];
}

export interface GamePack {
  key: string;
  title: string;
  generation: number;
  versions: string[];
  bosses: BossFight[];
}

export interface BossesResponse {
  hasPack: boolean;
  badgesCount: number;
  nextLevelCap: number | null;
  bosses: BossFight[];
  defeatedBosses?: DefeatedBossRecord[];
}

export interface TypeRow {
  type: string;
  weak4x: number;
  weak2x: number;
  neutral: number;
  resistHalf: number;
  resistQuarter: number;
  immune: number;
  netScore: number;
  members: { pokemonId: string; multiplier: number }[];
}

export interface OffensiveTypeRow {
  type: string;
  superEffectiveCount: number;
}

export interface TypeCoverageResult {
  generation: number;
  defensive: TypeRow[];
  offensive: OffensiveTypeRow[];
}

export interface NatureInfo {
  name: string;
  increasedStat: string | null;
  decreasedStat: string | null;
  isNeutral: boolean;
  summary: string;
}

export interface BaseStats {
  hp: number;
  atk: number;
  def: number;
  spA: number;
  spD: number;
  spe: number;
  bst: number;
}

export interface SpeciesSummary {
  speciesId: number;
  name: string;
  types: string[];
  baseStats: BaseStats;
}

export interface LevelUpMove {
  level: number;
  move: string;
}

export interface EvolutionLink {
  speciesId: number;
  speciesName: string;
  form: number;
  method: string;
  level: number;
  condition: string;
}

export interface EvolutionStageNode {
  speciesId: number;
  speciesName: string;
  form: number;
  stage: number;
  fromSpeciesId: number | null;
  condition: string;
}

export interface SpeciesDetail {
  speciesId: number;
  name: string;
  form: number;
  gameVersion: string;
  generation: number;
  levelUpGameVersion: string;
  levelUpGeneration: number;
  tmGameVersion: string;
  tmGeneration: number;
  types: string[];
  abilities: string[];
  baseStats: BaseStats;
  levelUpMoves: LevelUpMove[];
  tmMoves: string[];
  evolvesFrom: EvolutionLink | null;
  evolvesTo: EvolutionLink[];
  evolutionChain: EvolutionStageNode[];
  defensiveMatchups: Record<string, number>;
}

export interface DamageCalcRequest {
  pokemonId: string;
  bossId: string;
  bossMonIndex: number;
  playerAttacking: boolean;
  moveName: string;
  basePower: number;
  category: 'Physical' | 'Special';
  moveType?: string | null;
  atkStage?: number;
  defStage?: number;
  isCrit?: boolean;
}

export interface DamageCalcResult {
  minDamage: number;
  maxDamage: number;
  defenderMaxHp: number;
  minPercent: number;
  maxPercent: number;
  typeEffectiveness: number;
  isStab: boolean;
  resolvedMoveType: string;
  koText: string;
}

// Lockstep Data & Solo Feature Types
export interface LsFusionConfig {
  spriteBase: string;
  customPath: string;
  generatedPath: string;
}

export interface LsGamePackSummary {
  id: string;
  sort: number;
  kind: 'official' | 'romhack' | 'fangame';
  generation: number;
  dataGeneration: number;
  dexLimit: number;
  spriteSet: string;
  versionGroup: string;
  trainerSet?: string | null;
  catchEngine?: string | null;
  missingBalls: string[];
  regionalForms: boolean;
  speciesAllowlist: boolean;
  nameLang?: string | null;
  speciesData?: string | null;
  fakemonPack?: string | null;
  fusion?: LsFusionConfig | null;
  names: Record<string, string>;
  gameVersion: string;
  evolutionOverrideCategories: string[];
  hasEncounters: boolean;
  hasTrainers: boolean;
  hasLocations: boolean;
  isCustom: boolean;
}

export interface LsRoute {
  id: number;
  names: Record<string, string>;
  type: 'route' | 'static';
  postgame: boolean;
  region?: string | null;
}

export interface LsLevelCap {
  id: number;
  names: Record<string, string>;
  location: Record<string, string>;
  badge?: Record<string, string> | null;
  max_level?: number | null;
  sprite?: string | null;
  region?: string | null;
  kind?: string | null;
}

export interface LsEncounterSlot {
  method: string;
  pokemonId: number;
  minLevel: number;
  maxLevel: number;
  chance?: number | null;
  time?: string | null;
  season?: string | null;
  version?: string | null;
  area?: Record<string, string> | null;
}

export interface LsTrainerMon {
  pokemonId: number;
  bodyId?: number | null;
  level: number;
  moves?: string[] | null;
  item?: string | null;
  ability?: string | null;
  nature?: string | null;
}

export interface LsTrainer {
  name: Record<string, string>;
  class?: Record<string, string> | null;
  partner?: Record<string, string> | null;
  levelCapId?: number | null;
  gameTrainerId?: number | null;
  variant?: string | null;
  double: boolean;
  optional: boolean;
  team: LsTrainerMon[];
}

export interface LsPokemonStats {
  KP: number;
  'Ang.': number;
  'Vert.': number;
  'Sp.-A.': number;
  'Sp.-V.': number;
  'Init.': number;
  Summe: number;
  Spezial?: number | null;
}

export interface LsPokemon {
  id: number;
  names: Record<string, string>;
  types: string[];
  family_id: number;
  stats: LsPokemonStats;
  legendary: boolean;
  weight?: number | null;
  baseId?: number | null;
  formNames?: Record<string, string> | null;
  since?: number | null;
  regional?: boolean | null;
}

export interface LsEvolutionMethod {
  kind: string;
  level?: number | null;
  item?: string | null;
  time?: string | null;
  name?: string | null;
  move?: string | null;
  species?: string | null;
  location?: string | null;
  note?: string | null;
}

export interface LsEvolutionEntry {
  id: number;
  evolvesFrom?: number | null;
  evolvesTo: number[];
  method?: LsEvolutionMethod | null;
}

export interface LsMoveResolved {
  type: string;
  damaging: boolean;
  damageClass: string;
  power?: number | null;
  accuracy?: number | null;
  pp?: number | null;
  names: Record<string, string>;
  flavor?: string | null;
}

export interface LsTmCompatEntry {
  machine?: { kind: string; ids: number[] } | null;
  tutor?: number[] | null;
}

export interface DamageMoveOption {
  name: string;
  type: string | null;
  category: 'physical' | 'special' | 'status' | null;
  power: number | null;
}

export interface ReferenceBundle {
  game: LsGamePackSummary;
  dataGeneration: number;
  routes: LsRoute[];
  levelCaps: LsLevelCap[];
  encounters: Record<string, LsEncounterSlot[]>;
  trainers: Record<string, LsTrainer[]>;
  locations: Record<string, number[]>;
  pokemon: LsPokemon[];
  evolutions: LsEvolutionEntry[];
  catchRates: Record<string, number>;
  moves: Record<string, LsMoveResolved>;
  tmCompat: Record<string, LsTmCompatEntry>;
  items: Record<string, { names: Record<string, string> }>;
  abilities: Record<string, { names: Record<string, string> }>;
  natures: Record<string, { names: Record<string, string>; up?: string | null; down?: string | null }>;
  effectiveness: Record<string, Record<string, number>>;
  fusionIfByOurId?: Record<string, number> | null;
}

export interface TmLearnerResult {
  pokemonId: string;
  speciesId: number;
  speciesName: string;
  nickname: string;
  status: string;
  level: number;
  fusionBodySpeciesId?: number | null;
  methods: string[];
}

export interface EvolutionItemNeeded {
  itemSlug: string;
  itemNames: Record<string, string>;
  kind: string;
  pokemonId: string;
  pokemonDisplayName: string;
  fromId: number;
  fromNames: Record<string, string>;
  toId: number;
  toNames: Record<string, string>;
  alternative: boolean;
  isFusionBody: boolean;
}

export interface RunStatsSegment {
  key: string;
  capId?: number | null;
  names: Record<string, string>;
  levelCap?: number | null;
  defeatedAt?: string | null;
  caught: number;
  missed: number;
  deaths: number;
}

export interface RunStatsResponse {
  outcome: RunOutcome;
  wonAt?: string | null;
  lostAt?: string | null;
  caught: number;
  missed: number;
  deaths: number;
  catchRate: number;
  hallOfFame: DefeatedBossRecord[];
  segments: RunStatsSegment[];
  timeline: RunTimelineEvent[];
}

export interface BattleOpponent {
  pid: number;
  battle: string;
  species: number;
  level: number;
  hp: number;
  maxHp: number;
  status: 'sleep' | 'poison' | 'burn' | 'freeze' | 'paralysis' | null;
  wild: boolean;
}

export interface SyncStatusDto {
  enabled: boolean;
  mode: 'none' | 'retroarch' | 'lua';
  host: string;
  port: number;
  pairCode?: string | null;
  connected: boolean;
  gameCode?: string | null;
  gameLabel?: string | null;
  lastSeenAt?: string | null;
  lastError?: string | null;
  opponent?: BattleOpponent | null;
  policy: SyncPolicy;
}

export interface SyncTestResult {
  ok: boolean;
  status?: string | null;
  gameCode?: string | null;
  gameLabel?: string | null;
  error?: string | null;
}

export interface OverlayMon {
  id: string;
  speciesId: number;
  speciesName: string;
  nickname: string;
  level: number;
  currentHp: number;
  maxHp: number;
  types: string[];
  isShiny: boolean;
  fusionBodySpeciesId?: number | null;
  fusionBodySpeciesName?: string | null;
  ball: string;
  deathCause?: string | null;
}

export interface OverlayBadge {
  id: number;
  name: string;
  names: Record<string, string>;
  sprite?: string | null;
  earned: boolean;
}

export interface OverlayPayload {
  name: string;
  gameTitle: string;
  packId: string;
  spriteSet: string;
  generation: number;
  outcome: RunOutcome;
  badgesCount: number;
  badges: OverlayBadge[];
  attempt?: number | null;
  best?: number | null;
  team: OverlayMon[];
  graveyard: OverlayMon[];
  counters: {
    caught: number;
    missed: number;
    dead: number;
    living: number;
    maxLives?: number | null;
    remainingLives?: number | null;
  };
  updatedAt: string;
}
