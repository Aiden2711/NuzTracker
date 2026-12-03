import { Fragment, useMemo, useState } from 'react';
import { Check, ChevronDown, ChevronRight, EyeOff, Plus, RotateCcw, Search, Sparkles, Swords } from 'lucide-react';
import { api } from '../api';
import { useBlindFlight } from '../lib/BlindFlightContext';
import { locName, useI18n } from '../lib/i18n';
import type { EncounterStatus, LsPokemon, ReferenceBundle, RouteEncounter, RouteEncounterTable, Run } from '../types';
import { PokemonSprite } from './PokemonSprite';

const STATUSES: EncounterStatus[] = ['Pending', 'Caught', 'Missed', 'Fled', 'Killed', 'Gift', 'Static', 'Shiny', 'Skipped'];

interface EncountersViewProps {
  run: Run;
  bundle?: ReferenceBundle | null;
  onUpdateEncounter: (locationId: number, status?: EncounterStatus, notes?: string) => Promise<void>;
  onAddCustomEncounter: (locationName: string, status?: EncounterStatus, notes?: string) => Promise<void>;
  onRefreshRun?: (updated: Run) => void;
}

export function EncountersView({
  run,
  bundle,
  onUpdateEncounter,
  onAddCustomEncounter,
  onRefreshRun,
}: EncountersViewProps) {
  const { lang, t } = useI18n();
  const blind = useBlindFlight();
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<string>('ALL');
  const [typeFilter, setTypeFilter] = useState<'all' | 'route' | 'static'>('all');
  const [expandedId, setExpandedId] = useState<number | null>(null);
  const [tables, setTables] = useState<Record<number, RouteEncounterTable>>({});
  const [customName, setCustomName] = useState('');
  const [catchingEnc, setCatchingEnc] = useState<RouteEncounter | null>(null);

  const monById = useMemo(() => new Map(run.pokemon.map((p) => [p.id, p])), [run.pokemon]);
  const lsRouteMap = useMemo(() => new Map((bundle?.routes ?? []).map((r) => [r.id, r])), [bundle]);
  const lsDexMap = useMemo(() => new Map((bundle?.pokemon ?? []).map((p) => [p.id, p])), [bundle]);
  const beatenSet = useMemo(() => new Set(run.beatenTrainers ?? []), [run.beatenTrainers]);
  const hiddenSet = useMemo(() => new Set(run.hiddenRouteIds ?? []), [run.hiddenRouteIds]);

  const ownedFamilies = useMemo(() => {
    const counts = new Map<string, number>();
    const famCounts = new Map<number, number>();
    for (const p of run.pokemon) {
      if (p.status === 'Released') continue;
      counts.set(p.evolutionLineKey, (counts.get(p.evolutionLineKey) ?? 0) + 1);
      const sp = lsDexMap.get(p.speciesId);
      if (sp) famCounts.set(sp.family_id, (famCounts.get(sp.family_id) ?? 0) + 1);
    }
    return { counts, famCounts };
  }, [run.pokemon, lsDexMap]);

  const toggleExpand = async (locationId: number) => {
    if (expandedId === locationId) {
      setExpandedId(null);
      return;
    }
    setExpandedId(locationId);
    if (!bundle && !tables[locationId]) {
      try {
        const res = await api.getRouteEncounters(run.gameVersion, locationId);
        setTables((prev) => ({ ...prev, [locationId]: res }));
      } catch { /* ignore */ }
    }
  };

  const rows = run.encounters.filter((e) => {
    if (hiddenSet.has(e.locationId)) return false;
    if (!run.ruleset.includeKanto && e.region?.toLowerCase() === 'kanto') return false;
    if (typeFilter === 'route' && e.routeType === 'static') return false;
    if (typeFilter === 'static' && e.routeType !== 'static') return false;
    if (filter !== 'ALL' && e.status !== filter) return false;
    if (query.trim()) {
      const q = query.toLowerCase();
      const mon = e.trackedPokemonId ? monById.get(e.trackedPokemonId) : undefined;
      const lsR = lsRouteMap.get(e.locationId);
      const locLabel = lsR ? locName(lsR.names, lang, e.locationName) : e.locationName;
      return (
        locLabel.toLowerCase().includes(q) ||
        e.locationName.toLowerCase().includes(q) ||
        (mon?.speciesName.toLowerCase().includes(q) ?? false) ||
        (mon?.nickname.toLowerCase().includes(q) ?? false)
      );
    }
    return true;
  });

  const canFuse = Boolean(bundle?.game.fusion || run.ruleset.fuseEverything);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="relative flex-1 min-w-[200px] max-w-sm">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-ink-subtle" />
          <input
            type="text"
            placeholder="Search route or Pokémon..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full rounded-lg border border-line bg-panel pl-9 pr-3 py-2 text-xs text-ink"
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-lg border border-line bg-panel p-0.5 text-[11px]">
            {(['all', 'route', 'static'] as const).map((k) => (
              <button
                key={k}
                type="button"
                onClick={() => setTypeFilter(k)}
                className={`rounded-md px-2 py-1 capitalize cursor-pointer ${typeFilter === k ? 'bg-emerald-600 text-white' : 'text-ink-muted hover:text-ink'}`}
              >
                {k}
              </button>
            ))}
          </div>

          <select
            value={filter}
            onChange={(e) => setFilter(e.target.value)}
            className="rounded-lg border border-line bg-panel px-2.5 py-2 text-xs text-ink"
          >
            <option value="ALL">All Statuses ({run.encounters.length})</option>
            {STATUSES.map((s) => (
              <option key={s} value={s}>{s}</option>
            ))}
          </select>

          <form
            onSubmit={async (e) => {
              e.preventDefault();
              if (!customName.trim()) return;
              await onAddCustomEncounter(customName.trim());
              setCustomName('');
            }}
            className="flex items-center gap-1.5"
          >
            <input
              type="text"
              placeholder="Custom route..."
              value={customName}
              onChange={(e) => setCustomName(e.target.value)}
              className="w-36 rounded-lg border border-line bg-panel px-2.5 py-2 text-xs text-ink"
            />
            <button
              type="submit"
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-sunken px-2.5 py-2 text-xs font-medium text-ink hover:bg-hover cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 text-emerald-400" />
              Add Route
            </button>
          </form>
        </div>
      </div>

      {rows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-line p-8 text-center text-sm text-ink-muted">
          No routes match your filter.
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-line bg-panel">
          <table className="w-full text-left text-xs">
            <thead className="border-b border-line text-[11px] uppercase text-ink-muted bg-sunken/50">
              <tr>
                <th className="px-4 py-2.5">Location</th>
                <th className="px-3 py-2.5">Status</th>
                <th className="px-3 py-2.5">Pokémon</th>
                <th className="px-3 py-2.5">Actions</th>
                <th className="px-3 py-2.5">Notes</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {rows.map((enc) => {
                const mon = enc.trackedPokemonId ? monById.get(enc.trackedPokemonId) : undefined;
                const isDupe = mon ? (ownedFamilies.counts.get(mon.evolutionLineKey) ?? 0) > 1 : false;
                const isOpen = expandedId === enc.locationId;
                const lsR = lsRouteMap.get(enc.locationId);
                const locLabel = lsR ? locName(lsR.names, lang, enc.locationName) : enc.locationName;
                const lsSlots = bundle?.encounters[String(enc.locationId)] ?? [];
                const lsTrainers = bundle?.trainers[String(enc.locationId)] ?? [];
                const pkhexTable = tables[enc.locationId];

                return (
                  <Fragment key={enc.locationId}>
                    <tr className="hover:bg-hover/40">
                      <td className="px-4 py-2.5 font-medium text-ink">
                        <button
                          type="button"
                          onClick={() => void toggleExpand(enc.locationId)}
                          className="inline-flex items-center gap-1.5 text-left hover:text-emerald-400 cursor-pointer"
                        >
                          {isOpen ? <ChevronDown className="h-3.5 w-3.5 text-emerald-400" /> : <ChevronRight className="h-3.5 w-3.5 text-ink-subtle" />}
                          <span>{locLabel}</span>
                          {enc.routeType === 'static' && (
                            <span className="rounded bg-violet-500/15 px-1.5 py-0.5 text-[9px] font-semibold uppercase text-violet-300">
                              Static
                            </span>
                          )}
                        </button>
                      </td>
                      <td className="px-3 py-2.5">
                        <select
                          value={enc.status}
                          onChange={(e) => void onUpdateEncounter(enc.locationId, e.target.value as EncounterStatus)}
                          className="rounded-md border border-line bg-sunken px-2 py-1 text-xs text-ink"
                        >
                          {STATUSES.map((s) => (
                            <option key={s} value={s}>{s}</option>
                          ))}
                        </select>
                      </td>
                      <td className="px-3 py-2.5 text-ink">
                        {mon ? (
                          <div className="inline-flex items-center gap-2">
                            <PokemonSprite
                              speciesId={mon.speciesId}
                              bodySpeciesId={mon.fusionBodySpeciesId}
                              packId={run.packId}
                              spriteSet={bundle?.game.spriteSet}
                              isShiny={mon.isShiny}
                              alt={mon.speciesName}
                              className="h-7 w-7 object-contain"
                            />
                            <span className="font-medium">{mon.nickname || mon.speciesName}</span>
                            <span className="text-[11px] text-ink-subtle tabular-nums">({mon.speciesName} Lv.{mon.level})</span>
                            {mon.status === 'Dead' && (
                              <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] text-rose-300">Dead</span>
                            )}
                            {run.ruleset.dupesClause && isDupe && (
                              <span className="rounded bg-amber-500/20 px-1.5 py-0.5 text-[10px] text-amber-300">Dupe</span>
                            )}
                          </div>
                        ) : enc.caughtSpeciesName ? (
                          <span className="text-ink-muted">{enc.caughtSpeciesName}</span>
                        ) : (
                          <span className="text-ink-subtle">—</span>
                        )}
                      </td>
                      <td className="px-3 py-2.5">
                        <div className="flex items-center gap-1.5">
                          {onRefreshRun && bundle && (
                            <button
                              type="button"
                              onClick={() => setCatchingEnc(enc)}
                              className="rounded border border-emerald-500/40 bg-emerald-500/10 px-2 py-1 text-[11px] font-medium text-emerald-300 hover:bg-emerald-500/20 cursor-pointer"
                            >
                              {mon ? 'Edit' : 'Catch'}
                            </button>
                          )}
                          {onRefreshRun && enc.status !== 'Pending' && (
                            <button
                              type="button"
                              title="Reset Encounter"
                              onClick={async () => onRefreshRun(await api.deleteCatch(run.id, enc.locationId))}
                              className="rounded border border-line bg-sunken p-1 text-ink-muted hover:text-ink cursor-pointer"
                            >
                              <RotateCcw className="h-3 w-3" />
                            </button>
                          )}
                        </div>
                      </td>
                      <td className="px-3 py-2.5">
                        <input
                          type="text"
                          defaultValue={enc.notes ?? ''}
                          placeholder="Add note..."
                          onBlur={(e) => {
                            if (e.target.value !== (enc.notes ?? ''))
                              void onUpdateEncounter(enc.locationId, undefined, e.target.value);
                          }}
                          className="w-full min-w-[120px] rounded border border-transparent bg-transparent px-2 py-1 text-xs text-ink focus:border-line focus:bg-sunken"
                        />
                      </td>
                    </tr>
                    {isOpen && (
                      <tr className="bg-canvas/70">
                        <td colSpan={5} className="px-6 py-3 space-y-3">
                          {blind.active && enc.status === 'Pending' ? (
                            <div className="flex items-center gap-2 text-xs text-violet-300 py-2">
                              <EyeOff className="h-4 w-4" />
                              Future wild tables and route trainers are hidden in Blind Flight until entered.
                            </div>
                          ) : (
                            <>
                              {bundle ? (
                                lsSlots.length === 0 ? (
                                  <p className="text-xs text-ink-subtle">No wild encounters listed for this location.</p>
                                ) : (
                                  <div className="flex flex-wrap gap-2">
                                    {lsSlots.map((slot, idx) => {
                                      const sp = lsDexMap.get(slot.pokemonId);
                                      const dupeOwned = run.ruleset.dupesClause && sp && (ownedFamilies.famCounts.get(sp.family_id) ?? 0) > 0;
                                      return (
                                        <div
                                          key={`${slot.pokemonId}-${slot.method}-${idx}`}
                                          className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs ${
                                            dupeOwned ? 'border-amber-500/30 bg-amber-500/5 opacity-75' : 'border-line bg-panel'
                                          }`}
                                        >
                                          <PokemonSprite
                                            speciesId={slot.pokemonId}
                                            packId={bundle.game.id}
                                            spriteSet={bundle.game.spriteSet}
                                            alt={sp ? locName(sp.names, lang) : `#${slot.pokemonId}`}
                                            className="h-7 w-7 object-contain"
                                          />
                                          <div>
                                            <div className="font-medium text-ink flex items-center gap-1">
                                              {sp ? locName(sp.names, lang) : `#${slot.pokemonId}`}
                                              {dupeOwned && <span className="text-[10px] text-amber-300">Dupe</span>}
                                            </div>
                                            <div className="text-[10px] text-ink-subtle tabular-nums">
                                              {slot.method} • Lv.{slot.minLevel === slot.maxLevel ? slot.minLevel : `${slot.minLevel}–${slot.maxLevel}`}
                                              {slot.chance ? ` • ${slot.chance}%` : ''}
                                            </div>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                )
                              ) : !pkhexTable ? (
                                <p className="text-xs text-ink-subtle">{t.common.loading}</p>
                              ) : pkhexTable.slots.length === 0 ? (
                                <p className="text-xs text-ink-subtle">No wild encounter table for this location.</p>
                              ) : (
                                <div className="flex flex-wrap gap-2">
                                  {pkhexTable.slots.map((slot, idx) => (
                                    <div key={`${slot.speciesId}-${idx}`} className="flex items-center gap-2 rounded-lg border border-line bg-panel px-2.5 py-1.5 text-xs">
                                      <PokemonSprite speciesId={slot.speciesId} alt={slot.speciesName} className="h-7 w-7 object-contain" />
                                      <div>
                                        <div className="font-medium text-ink">{slot.speciesName}</div>
                                        <div className="text-[10px] text-ink-subtle tabular-nums">{slot.method} • Lv.{slot.minLevel}–{slot.maxLevel}</div>
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              )}

                              {lsTrainers.length > 0 && onRefreshRun && (
                                <div className="border-t border-line pt-2 space-y-1.5">
                                  <div className="text-[11px] font-semibold uppercase tracking-wider text-ink-muted flex items-center gap-1.5">
                                    <Swords className="h-3.5 w-3.5 text-amber-400" />
                                    {t.journey.trainers}
                                  </div>
                                  <div className="flex flex-wrap gap-2">
                                    {lsTrainers.map((tr, tIdx) => {
                                      const tKey = `${enc.locationId}:${tIdx}:${tr.name.en ?? tIdx}`;
                                      const beaten = beatenSet.has(tKey);
                                      return (
                                        <button
                                          key={tKey}
                                          type="button"
                                          onClick={async () => onRefreshRun(await api.toggleTrainer(run.id, tKey))}
                                          className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-[11px] cursor-pointer ${
                                            beaten
                                              ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300 line-through'
                                              : 'border-line bg-panel text-ink hover:bg-hover'
                                          }`}
                                        >
                                          {beaten && <Check className="h-3 w-3" />}
                                          <span>{locName(tr.name, lang)}</span>
                                          <span className="text-ink-subtle tabular-nums">({tr.team.map((tm) => `Lv.${tm.level}`).join(', ')})</span>
                                        </button>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </>
                          )}
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
            </tbody>
          </table>
        </div>
      )}

      {catchingEnc && bundle && onRefreshRun && (
        <QuickCatchModal
          runId={run.id}
          packId={bundle.game.id}
          encounter={catchingEnc}
          dex={bundle.pokemon}
          canFuse={canFuse}
          onClose={() => setCatchingEnc(null)}
          onSaved={(updated) => {
            onRefreshRun(updated);
            setCatchingEnc(null);
          }}
        />
      )}
    </div>
  );
}

function QuickCatchModal({
  runId,
  packId,
  encounter,
  dex,
  canFuse,
  onClose,
  onSaved,
}: {
  runId: string;
  packId: string;
  encounter: RouteEncounter;
  dex: LsPokemon[];
  canFuse: boolean;
  onClose: () => void;
  onSaved: (run: Run) => void;
}) {
  const { lang, t } = useI18n();
  const [search, setSearch] = useState('');
  const [speciesId, setSpeciesId] = useState<number>(encounter.caughtSpeciesId ?? dex[0]?.id ?? 1);
  const [bodyId, setBodyId] = useState<number | ''>(encounter.fusionBodySpeciesId ?? '');
  const [status, setStatus] = useState<EncounterStatus>(encounter.status === 'Pending' ? 'Caught' : encounter.status);
  const [nickname, setNickname] = useState('');
  const [level, setLevel] = useState(5);
  const [shiny, setShiny] = useState(Boolean(encounter.isShiny));
  const [saving, setSaving] = useState(false);

  const filteredDex = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return dex.slice(0, 120);
    return dex.filter((p) => locName(p.names, lang).toLowerCase().includes(q) || String(p.id) === q).slice(0, 120);
  }, [dex, search, lang]);

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" onClick={onClose}>
      <form
        onClick={(e) => e.stopPropagation()}
        onSubmit={async (e) => {
          e.preventDefault();
          setSaving(true);
          try {
            const updated = await api.recordCatch(runId, encounter.locationId, {
              speciesId,
              fusionBodySpeciesId: bodyId === '' ? null : Number(bodyId),
              nickname: nickname.trim() || undefined,
              level,
              status,
              isShiny: shiny,
            });
            onSaved(updated);
          } finally {
            setSaving(false);
          }
        }}
        className="w-full max-w-md rounded-2xl border border-line bg-panel p-5 space-y-3 shadow-2xl text-xs"
      >
        <h3 className="text-base font-bold text-ink">Record Encounter — {encounter.locationName}</h3>
        <input
          type="text"
          placeholder={t.common.search}
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          className="w-full rounded-lg border border-line bg-sunken px-3 py-1.5 text-ink"
        />
        <select
          value={speciesId}
          onChange={(e) => setSpeciesId(Number(e.target.value))}
          className="w-full rounded-lg border border-line bg-sunken px-3 py-2 text-ink"
        >
          {filteredDex.map((p) => (
            <option key={p.id} value={p.id}>
              #{p.id} {locName(p.names, lang)}
            </option>
          ))}
        </select>

        {canFuse && (
          <div>
            <label className="block text-ink-muted mb-1">Wild Fusion Body (optional)</label>
            <select
              value={bodyId}
              onChange={(e) => setBodyId(e.target.value ? Number(e.target.value) : '')}
              className="w-full rounded-lg border border-line bg-sunken px-3 py-2 text-ink"
            >
              <option value="">None (Unfused)</option>
              {dex.slice(0, 420).map((p) => (
                <option key={p.id} value={p.id}>
                  #{p.id} {locName(p.names, lang)}
                </option>
              ))}
            </select>
          </div>
        )}

        <div className="grid grid-cols-3 gap-2">
          <div>
            <label className="block text-ink-muted mb-1">Status</label>
            <select value={status} onChange={(e) => setStatus(e.target.value as EncounterStatus)} className="w-full rounded-lg border border-line bg-sunken px-2 py-1.5 text-ink">
              {['Caught', 'Gift', 'Static', 'Shiny', 'Missed', 'Fled', 'Killed', 'Skipped'].map((s) => (
                <option key={s} value={s}>{s}</option>
              ))}
            </select>
          </div>
          <div>
            <label className="block text-ink-muted mb-1">Nickname</label>
            <input type="text" value={nickname} onChange={(e) => setNickname(e.target.value)} className="w-full rounded-lg border border-line bg-sunken px-2.5 py-1.5 text-ink" />
          </div>
          <div>
            <label className="block text-ink-muted mb-1">Level</label>
            <input type="number" min={1} max={100} value={level} onChange={(e) => setLevel(Number(e.target.value))} className="w-full rounded-lg border border-line bg-sunken px-2.5 py-1.5 text-ink" />
          </div>
        </div>

        <label className="inline-flex items-center gap-2 cursor-pointer text-ink">
          <input type="checkbox" checked={shiny} onChange={(e) => setShiny(e.target.checked)} />
          <Sparkles className="h-3.5 w-3.5 text-amber-400" /> Shiny
        </label>

        <div className="flex items-center justify-between pt-2">
          <PokemonSprite
            speciesId={speciesId}
            bodySpeciesId={bodyId === '' ? null : Number(bodyId)}
            packId={packId}
            isShiny={shiny}
            alt="Preview"
            className="h-12 w-12 object-contain"
          />
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="rounded-lg border border-line px-3 py-1.5 text-ink-muted hover:text-ink cursor-pointer">
              {t.common.cancel}
            </button>
            <button type="submit" disabled={saving} className="rounded-lg bg-emerald-600 px-4 py-1.5 font-semibold text-white hover:bg-emerald-500 cursor-pointer">
              {t.common.save}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
