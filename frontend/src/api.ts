import type {
  BattleOpponent,
  BossesResponse,
  BossMatchupResult,
  DamageCalcRequest,
  DamageCalcResult,
  DamageMoveOption,
  EncounterStatus,
  EvolutionItemNeeded,
  GamePack,
  GuidesResponse,
  LsGamePackSummary,
  LsTmCompatEntry,
  NatureInfo,
  OverlayConfig,
  OverlayPayload,
  PokemonStatus,
  ReferenceBundle,
  RouteEncounterTable,
  RulePreset,
  Ruleset,
  Run,
  RunOutcome,
  RunStatsResponse,
  SpeciesDetail,
  SpeciesSummary,
  SyncPolicy,
  SyncStatusDto,
  SyncTestResult,
  TmLearnerResult,
  TypeCoverageResult,
} from './types';

async function jsonFetch<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    try {
      const err = await res.json();
      if (err?.error) msg = err.error;
    } catch { /* ignore */ }
    throw new Error(msg);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

export const api = {
  listGames: () => jsonFetch<GamePack[]>('/api/games'),
  listPacks: () => jsonFetch<LsGamePackSummary[]>('/api/packs'),
  getPackDetail: (packId: string) => jsonFetch<{ game: LsGamePackSummary; routes: unknown[]; levelCaps: unknown[]; hasEncounters: boolean; hasTrainers: boolean }>(`/api/packs/${encodeURIComponent(packId)}`),
  saveCustomPack: (bundle: unknown) =>
    jsonFetch<{ packId?: string; issues: { level: string; file: string; at: string; message: string }[] }>('/api/packs/custom', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(bundle),
    }),
  exportCustomPack: (packId: string) => jsonFetch<Record<string, unknown>>(`/api/packs/custom/${encodeURIComponent(packId)}`),
  deleteCustomPack: (packId: string) => jsonFetch<void>(`/api/packs/custom/${encodeURIComponent(packId)}`, { method: 'DELETE' }),
  getReferenceBundle: (packId: string, lang = 'en') =>
    jsonFetch<ReferenceBundle>(`/api/reference/bundle?packId=${encodeURIComponent(packId)}&lang=${encodeURIComponent(lang)}`),
  getTmCatalog: (packId: string, tutorPackId: string) =>
    jsonFetch<Record<string, LsTmCompatEntry>>(`/api/reference/tm-catalog?${new URLSearchParams({ packId, tutorPackId })}`),
  queryTmCompat: (packId: string, move: string, runId?: string, tutorPackId?: string) => {
    const p = new URLSearchParams({ packId, move });
    if (runId) p.set('runId', runId);
    if (tutorPackId) p.set('tutorPackId', tutorPackId);
    return jsonFetch<{ entry?: LsTmCompatEntry | null; learners: TmLearnerResult[] }>(`/api/reference/tm-compat?${p.toString()}`);
  },

  listRuns: () => jsonFetch<Run[]>('/api/runs'),
  createRun: (
    name: string,
    gameVersion: string,
    generation: number,
    ruleset?: Ruleset,
    opts?: {
      packId?: string;
      isRandomized?: boolean;
      freeTeamMode?: boolean;
      houseRulesMarkdown?: string;
      overlay?: OverlayConfig;
    },
  ) =>
    jsonFetch<Run>('/api/runs', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, gameVersion, generation, ruleset, ...opts }),
    }),
  updateRun: (
    id: string,
    data: {
      name?: string;
      ruleset?: Ruleset;
      packId?: string;
      isRandomized?: boolean;
      freeTeamMode?: boolean;
      houseRulesMarkdown?: string;
      hiddenRouteIds?: number[];
      encounterOrder?: number[];
      overlay?: OverlayConfig;
    },
  ) =>
    jsonFetch<Run>(`/api/runs/${id}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
  deleteRun: (id: string) => jsonFetch<void>(`/api/runs/${id}`, { method: 'DELETE' }),
  importJsonRun: (run: Run) =>
    jsonFetch<Run>('/api/runs/import-json', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(run),
    }),
  importSaveIntoRun: async (runId: string, file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return jsonFetch<{ run: Run }>(`/api/runs/${runId}/import-save`, { method: 'POST', body: fd });
  },
  createRunFromSave: async (file: File) => {
    const fd = new FormData();
    fd.append('file', file);
    return jsonFetch<Run>('/api/runs/from-save', { method: 'POST', body: fd });
  },
  setWatchPath: (runId: string, path: string | null) =>
    jsonFetch<Run>(`/api/runs/${runId}/watch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ path }),
    }),
  resolveDiffEvent: (runId: string, eventId: string, action: string, deathCause?: string, deathLocation?: string, routeId?: number, bossId?: string) =>
    jsonFetch<Run>(`/api/runs/${runId}/diff-events/${eventId}/resolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ action, deathCause, deathLocation, routeId, bossId }),
    }),
  updateEncounter: (runId: string, locationId: number, status?: EncounterStatus, notes?: string) =>
    jsonFetch<Run>(`/api/runs/${runId}/encounters/${locationId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ status, notes }),
    }),
  recordCatch: (
    runId: string,
    locationId: number,
    data: {
      speciesId?: number | null;
      speciesName?: string;
      fusionBodySpeciesId?: number | null;
      fusionBodySpeciesName?: string | null;
      nickname?: string;
      level?: number;
      status?: EncounterStatus;
      isShiny?: boolean;
      ball?: string;
      notes?: string;
      addToParty?: boolean;
    },
  ) =>
    jsonFetch<Run>(`/api/runs/${runId}/encounters/${locationId}/catch`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
  deleteCatch: (runId: string, locationId: number) =>
    jsonFetch<Run>(`/api/runs/${runId}/encounters/${locationId}/catch`, { method: 'DELETE' }),
  toggleTrainer: (runId: string, trainerKey: string) =>
    jsonFetch<Run>(`/api/runs/${runId}/trainers/${encodeURIComponent(trainerKey)}/toggle`, { method: 'POST' }),

  updatePokemon: (
    runId: string,
    pokemonId: string,
    data: {
      status?: PokemonStatus;
      deathCause?: string;
      deathLocation?: string;
      nickname?: string;
      level?: number;
      currentHp?: number;
      maxHp?: number;
      heldItem?: string | null;
      moves?: string[];
      ability?: string;
      nature?: string;
    },
  ) =>
    jsonFetch<Run>(`/api/runs/${runId}/pokemon/${pokemonId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
  addManualPokemon: (
    runId: string,
    data: {
      speciesId: number;
      speciesName?: string;
      fusionBodySpeciesId?: number | null;
      nickname?: string;
      level?: number;
      status?: PokemonStatus;
      isShiny?: boolean;
      ball?: string;
      metLocationName?: string;
    },
  ) =>
    jsonFetch<Run>(`/api/runs/${runId}/pokemon/manual`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
  evolvePokemon: (runId: string, pokemonId: string, targetSpeciesId: number, evolveBody = false) =>
    jsonFetch<Run>(`/api/runs/${runId}/pokemon/${pokemonId}/evolve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ targetSpeciesId, evolveBody }),
    }),
  fusePokemon: (runId: string, headPokemonId: string, bodyPokemonId: string, consumeBody = true, nickname?: string) =>
    jsonFetch<Run>(`/api/runs/${runId}/pokemon/fuse`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ headPokemonId, bodyPokemonId, consumeBody, nickname }),
    }),
  swapFusion: (runId: string, pokemonId: string) =>
    jsonFetch<Run>(`/api/runs/${runId}/pokemon/${pokemonId}/swap-fusion`, { method: 'POST' }),
  splitFusion: (runId: string, pokemonId: string, spawnBodyToBox = true) =>
    jsonFetch<Run>(`/api/runs/${runId}/pokemon/${pokemonId}/split-fusion`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ spawnBodyToBox }),
    }),

  toggleBossDefeated: (runId: string, bossId: string) =>
    jsonFetch<Run>(`/api/runs/${runId}/bosses/${encodeURIComponent(bossId)}/toggle-defeated`, { method: 'POST' }),
  setOutcome: (runId: string, outcome: RunOutcome) =>
    jsonFetch<Run>(`/api/runs/${runId}/outcome`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ outcome }),
    }),
  getEvolutionItems: (runId: string) => jsonFetch<EvolutionItemNeeded[]>(`/api/runs/${runId}/evolution-items`),
  getStats: (runId: string) => jsonFetch<RunStatsResponse>(`/api/runs/${runId}/stats`),

  listPresets: () => jsonFetch<RulePreset[]>('/api/rule-presets'),
  savePreset: (data: { id?: string; name: string; ruleset: Ruleset; houseRulesMarkdown: string }) =>
    jsonFetch<RulePreset>('/api/rule-presets', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
  deletePreset: (id: string) => jsonFetch<void>(`/api/rule-presets/${id}`, { method: 'DELETE' }),
  exportBackup: () => jsonFetch<{ version: number; exportedAt: string; runs: Run[]; presets: RulePreset[] }>('/api/backup/export'),
  importBackup: (data: { runs?: Run[]; presets?: RulePreset[] }) =>
    jsonFetch<{ importedRuns: number; importedPresets: number }>('/api/backup/import', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),

  getSyncStatus: (runId: string) => jsonFetch<SyncStatusDto>(`/api/runs/${runId}/sync/status`),
  saveSyncConfig: (runId: string, data: { enabled?: boolean; mode?: 'none' | 'retroarch' | 'lua'; host?: string; port?: number; policy?: SyncPolicy }) =>
    jsonFetch<Run>(`/api/runs/${runId}/sync/config`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
  regeneratePairCode: (runId: string) => jsonFetch<Run>(`/api/runs/${runId}/sync/regenerate-code`, { method: 'POST' }),
  testSyncConnection: (runId: string, data?: { mode?: string; host?: string; port?: number; pairCode?: string }) =>
    jsonFetch<SyncTestResult>(`/api/runs/${runId}/sync/test`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data ?? {}),
    }),
  syncScriptUrl: (runId: string, target: 'mgba' | 'bizhawk' | 'bizhawk-bat' | 'desmume', host?: string, port?: number) => {
    const p = new URLSearchParams();
    if (host) p.set('host', host);
    if (port) p.set('port', String(port));
    const qs = p.toString();
    return `/api/runs/${runId}/sync/script/${target}${qs ? `?${qs}` : ''}`;
  },

  generateOverlayKey: (runId: string) => jsonFetch<{ overlayKey: string }>(`/api/runs/${runId}/overlay/key`, { method: 'POST' }),
  saveOverlaySettings: (runId: string, data: OverlayConfig) =>
    jsonFetch<Run>(`/api/runs/${runId}/overlay/settings`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }),
  getOverlay: (overlayKey: string) => jsonFetch<OverlayPayload>(`/api/overlay/${encodeURIComponent(overlayKey)}`),

  getBosses: (runId: string) => jsonFetch<BossesResponse>(`/api/runs/${runId}/bosses`),
  getTypeCoverage: (runId: string, pokemonIds?: string[]) =>
    jsonFetch<TypeCoverageResult>(`/api/runs/${runId}/type-coverage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ pokemonIds: pokemonIds ?? null }),
    }),
  exportShowdown: (runId: string, scope: 'party' | 'box' | 'all' | 'one', pokemonId?: string) =>
    jsonFetch<{ text: string }>(`/api/runs/${runId}/export/showdown?scope=${scope}${pokemonId ? `&pokemonId=${pokemonId}` : ''}`),
  getNatures: () => jsonFetch<NatureInfo[]>('/api/pokedex/natures'),
  listSpecies: (version?: string, q?: string) => {
    const params = new URLSearchParams();
    if (version) params.set('version', version);
    if (q) params.set('q', q);
    const qs = params.toString();
    return jsonFetch<SpeciesSummary[]>(`/api/pokedex/species${qs ? `?${qs}` : ''}`);
  },
  getSpeciesDetail: (
    speciesId: number,
    version?: string,
    form = 0,
    levelUpVersion?: string | null,
    tmVersion?: string | null,
  ) => {
    const params = new URLSearchParams();
    if (version) params.set('version', version);
    if (form) params.set('form', String(form));
    if (levelUpVersion) params.set('levelUpVersion', levelUpVersion);
    if (tmVersion) params.set('tmVersion', tmVersion);
    const qs = params.toString();
    return jsonFetch<SpeciesDetail>(`/api/pokedex/species/${speciesId}${qs ? `?${qs}` : ''}`);
  },
  getRouteEncounters: (version: string, locationId: number) =>
    jsonFetch<RouteEncounterTable>(`/api/pokedex/encounters?version=${encodeURIComponent(version)}&locationId=${locationId}`),
  getGuides: (runId: string) => jsonFetch<GuidesResponse>(`/api/runs/${runId}/guides`),
  getBossMatchup: (runId: string, bossId: string, pokemonIds?: string[]) =>
    jsonFetch<BossMatchupResult>(`/api/runs/${runId}/boss-matchup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ bossId, pokemonIds: pokemonIds ?? null }),
    }),
  setDeadOrder: (runId: string, deadOrder: string[]) =>
    jsonFetch<Run>(`/api/runs/${runId}/dead-order`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ deadOrder }),
    }),
  setBadges: (runId: string, badgesCount: number) =>
    jsonFetch<Run>(`/api/runs/${runId}/badges`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ badgesCount }),
    }),
  addCustomEncounter: (runId: string, locationName: string, status = 'Pending', notes?: string, routeType?: 'route' | 'static') =>
    jsonFetch<Run>(`/api/runs/${runId}/encounters`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ locationName, status, notes, routeType }),
    }),
  setBossNotes: (runId: string, bossId: string, notes: string) =>
    jsonFetch<Run>(`/api/runs/${runId}/boss-notes/${encodeURIComponent(bossId)}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ notes }),
    }),
  getDamageMoves: (runId: string, pokemonId: string, boss?: { id: string; index: number }) => {
    const params = new URLSearchParams({ pokemonId });
    if (boss) {
      params.set('bossId', boss.id);
      params.set('bossMonIndex', String(boss.index));
    }
    return jsonFetch<DamageMoveOption[]>(`/api/runs/${runId}/damage-moves?${params}`);
  },
  calcDamage: (runId: string, req: DamageCalcRequest) =>
    jsonFetch<DamageCalcResult>(`/api/runs/${runId}/damage-calc`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(req),
    }),
};

export function subscribeRunEvents(
  runId: string,
  onSync: (run: Run) => void,
  onError?: (msg: string) => void,
  onOpponent?: (opp: BattleOpponent | null) => void,
): () => void {
  const es = new EventSource(`/api/runs/${runId}/events`);
  es.onmessage = (ev) => {
    try {
      const payload = JSON.parse(ev.data);
      if ((payload.type === 'sync' || payload.type === 'update') && payload.run) {
        onSync(payload.run);
      } else if (payload.type === 'opponent' && onOpponent) {
        onOpponent(payload.opponent ?? null);
      } else if (payload.type === 'error' && onError) {
        onError(payload.message);
      }
    } catch { /* ignore */ }
  };
  return () => es.close();
}

export function subscribeOverlayEvents(
  overlayKey: string,
  onData: (data: OverlayPayload) => void,
  onError?: () => void,
): () => void {
  const es = new EventSource(`/api/overlay/${encodeURIComponent(overlayKey)}/events`);
  es.onmessage = (ev) => {
    try {
      const payload = JSON.parse(ev.data);
      if (payload.type === 'overlay' && payload.data) onData(payload.data);
    } catch { /* ignore */ }
  };
  es.onerror = () => onError?.();
  return () => es.close();
}
