import { useEffect, useMemo, useState } from 'react';
import { ArrowLeftRight, ArrowUpCircle, Award, Check, Copy, FileText, HeartPulse, Skull, Sparkles, Unlink } from 'lucide-react';
import { api } from '../api';
import { useBlindFlight } from '../lib/BlindFlightContext';
import { locName, useI18n } from '../lib/i18n';
import type { NatureInfo, PokemonStatus, ReferenceBundle, Run, TrackedPokemon } from '../types';
import { TYPE_COLORS } from '../utils/sprites';
import { FuseModal } from './FuseModal';
import { LifeCounterBar } from './LifeCounterBar';
import { EvolutionChainStrip, MOVESET_VERSIONS } from './PokedexView';
import { PokemonSprite } from './PokemonSprite';

let cachedNaturesPromise: Promise<NatureInfo[]> | null = null;
function loadNaturesCached(): Promise<NatureInfo[]> {
  cachedNaturesPromise ??= api.getNatures().catch(() => []);
  return cachedNaturesPromise;
}

interface PartyViewProps {
  run: Run;
  bundle?: ReferenceBundle | null;
  nextLevelCap: number | null;
  onUpdatePokemon: (pokemonId: string, status: PokemonStatus, deathCause?: string) => Promise<void>;
  onSetMaxLives: (maxLives: number | null) => Promise<void>;
  onSetDeadOrder: (order: string[]) => Promise<void>;
  onSetBadges: (badgesCount: number) => Promise<void>;
  onRefreshRun?: (updated: Run) => void;
}

export function PartyView({
  run,
  bundle,
  nextLevelCap,
  onUpdatePokemon,
  onSetMaxLives,
  onSetDeadOrder,
  onSetBadges,
  onRefreshRun,
}: PartyViewProps) {
  const { t } = useI18n();
  const blind = useBlindFlight();
  const [selected, setSelected] = useState<TrackedPokemon | null>(null);
  const [showSummary, setShowSummary] = useState(false);
  const [fuseTargetId, setFuseTargetId] = useState<string | null>(null);

  const party = run.pokemon.filter((p) => p.status === 'Party');
  const living = run.pokemon.filter((p) => p.status === 'Party' || p.status === 'Boxed');
  const boxedCount = run.pokemon.filter((p) => p.status === 'Boxed').length;
  const deadCount = run.pokemon.filter((p) => p.status === 'Dead').length;
  const caughtCount = run.encounters.filter((e) => ['Caught', 'Shiny', 'Gift', 'Static'].includes(e.status)).length;
  const canFuse = Boolean(bundle?.game.fusion || run.ruleset.fuseEverything);
  const spriteSet = bundle?.game.spriteSet;

  return (
    <div className="space-y-6">
      <LifeCounterBar run={run} onSetMaxLives={onSetMaxLives} onSetDeadOrder={onSetDeadOrder} />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        <StatCard label={t.header.party} value={`${party.length} / 6`} />
        <StatCard label="PC Boxed" value={String(boxedCount)} />
        <StatCard label={t.stats.deaths} value={String(deadCount)} accent="text-rose-400" />
        <StatCard label={t.stats.caught} value={String(caughtCount)} accent="text-emerald-400" />
      </div>

      {/* Badge Case & Run Summary trigger */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-line bg-panel px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wider text-ink-muted mr-1">Badge Case</span>
          {Array.from({ length: 8 }).map((_, idx) => {
            const num = idx + 1;
            const earned = num <= run.badgesCount;
            return (
              <button
                key={num}
                type="button"
                title={`Set badges to ${earned && num === run.badgesCount ? num - 1 : num}`}
                onClick={() => void onSetBadges(earned && num === run.badgesCount ? num - 1 : num)}
                className={`flex h-7 w-7 items-center justify-center rounded-md border text-xs font-semibold tabular-nums transition cursor-pointer ${
                  earned
                    ? 'border-amber-500/60 bg-amber-500/20 text-amber-300'
                    : 'border-line bg-canvas text-ink-subtle hover:text-ink'
                }`}
              >
                <Award className="h-3.5 w-3.5" />
              </button>
            );
          })}
          <span className="text-xs text-ink-muted tabular-nums ml-1">{run.badgesCount} / 8</span>
        </div>

        <div className="flex flex-wrap gap-2">
          {canFuse && onRefreshRun && living.filter((p) => !p.fusionBodySpeciesId).length >= 2 && (
            <button
              type="button"
              onClick={() => setFuseTargetId(living.find((p) => !p.fusionBodySpeciesId)?.id ?? null)}
              className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              {t.fusion.fuseBtn}
            </button>
          )}
          <button
            type="button"
            onClick={() => setShowSummary(true)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-sunken px-3 py-1.5 text-xs font-medium text-ink hover:bg-hover cursor-pointer"
          >
            <FileText className="h-3.5 w-3.5 text-emerald-400" />
            Run Summary Card
          </button>
        </div>
      </div>

      <div>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-wider text-ink-muted">Active Party</h2>
        {party.length === 0 ? (
          <div className="rounded-xl border border-dashed border-line p-8 text-center text-sm text-ink-muted">
            No party Pokémon yet. Click <strong>Sync Save</strong> in the top bar or record a catch on <strong>Encounters</strong>.
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {party.map((mon) => {
              const hpPct = mon.maxHp > 0 ? Math.max(0, Math.min(100, Math.round((mon.currentHp / mon.maxHp) * 100))) : 100;
              const capLimit = (nextLevelCap ?? 0) + (run.ruleset.teamCapDistance ?? 0);
              const overCap = run.ruleset.levelCaps && nextLevelCap !== null && mon.level > capLimit;
              return (
                <button
                  key={mon.id}
                  type="button"
                  onClick={() => setSelected(mon)}
                  className="flex flex-col gap-3 rounded-xl border border-line bg-panel p-4 text-left transition hover:border-line-strong cursor-pointer"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-3">
                      <PokemonSprite
                        speciesId={mon.speciesId}
                        bodySpeciesId={mon.fusionBodySpeciesId}
                        packId={run.packId}
                        spriteSet={spriteSet}
                        isShiny={mon.isShiny}
                        alt={mon.speciesName}
                        className="h-14 w-14 rounded-lg bg-canvas object-contain p-1"
                      />
                      <div>
                        <div className="flex items-center gap-1.5">
                          <span className="font-semibold text-ink">{mon.nickname || mon.speciesName}</span>
                          {mon.isShiny && <Sparkles className="h-3.5 w-3.5 text-amber-400" />}
                        </div>
                        <div className="text-xs text-ink-muted">
                          {mon.speciesName}
                          {mon.fusionBodySpeciesName ? ` / ${mon.fusionBodySpeciesName}` : ''}
                        </div>
                        {!blind.hideTypes && (
                          <div className="mt-1 flex flex-wrap gap-1">
                            {mon.types.map((tp, idx) => (
                              <span key={`${tp}-${idx}`} className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${TYPE_COLORS[tp] ?? ''}`}>
                                {tp}
                              </span>
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                    <span className={`rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ${overCap ? 'bg-rose-500/20 text-rose-300' : 'bg-sunken text-ink'}`}>
                      Lv.{mon.level}
                    </span>
                  </div>

                  <div>
                    <div className="mb-1 flex justify-between text-[11px] text-ink-muted tabular-nums">
                      <span>HP</span>
                      <span>{mon.currentHp} / {mon.maxHp}</span>
                    </div>
                    <div className="h-1.5 w-full overflow-hidden rounded-full bg-sunken">
                      <div
                        className={`h-full ${hpPct > 50 ? 'bg-emerald-500' : hpPct > 20 ? 'bg-amber-500' : 'bg-rose-500'}`}
                        style={{ width: `${hpPct}%` }}
                      />
                    </div>
                  </div>

                  <div className="flex items-center justify-between text-xs text-ink-muted">
                    <span>{mon.ability || '—'}</span>
                    <span>{mon.heldItem ? `@ ${mon.heldItem}` : 'No item'}</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {selected && (
        <PokemonInspectorModal
          runId={run.id}
          packId={run.packId}
          bundle={bundle}
          canFuse={canFuse}
          gameVersion={run.gameVersion}
          defaultLevelUpOverride={run.ruleset.levelUpVersionOverride}
          defaultTmOverride={run.ruleset.tmVersionOverride}
          pokemon={selected}
          onClose={() => setSelected(null)}
          onUpdateStatus={async (status, cause) => {
            await onUpdatePokemon(selected.id, status, cause);
            setSelected(null);
          }}
          onRefreshRun={(updated) => {
            onRefreshRun?.(updated);
            const refreshed = updated.pokemon.find((p) => p.id === selected.id) ?? null;
            setSelected(refreshed);
          }}
          onStartFuse={() => {
            const id = selected.id;
            setSelected(null);
            setFuseTargetId(id);
          }}
        />
      )}

      {fuseTargetId && bundle && onRefreshRun && (
        <FuseModal
          packId={run.packId ?? bundle.game.id}
          living={living}
          dex={bundle.pokemon}
          initialHeadId={fuseTargetId}
          onClose={() => setFuseTargetId(null)}
          onFuse={async (h, b, consume, nick) => {
            const updated = await api.fusePokemon(run.id, h, b, consume, nick);
            onRefreshRun(updated);
          }}
        />
      )}

      {showSummary && <RunSummaryModal run={run} spriteSet={spriteSet} onClose={() => setShowSummary(false)} />}
    </div>
  );
}

function StatCard({ label, value, accent = 'text-ink' }: { label: string; value: string; accent?: string }) {
  return (
    <div className="rounded-xl border border-line bg-panel px-4 py-3">
      <div className="text-xs text-ink-muted">{label}</div>
      <div className={`mt-1 text-xl font-semibold tabular-nums ${accent}`}>{value}</div>
    </div>
  );
}

function RunSummaryModal({ run, spriteSet, onClose }: { run: Run; spriteSet?: string; onClose: () => void }) {
  const [copied, setCopied] = useState(false);
  const party = run.pokemon.filter((p) => p.status === 'Party');
  const boxed = run.pokemon.filter((p) => p.status === 'Boxed').length;
  const dead = run.pokemon.filter((p) => p.status === 'Dead').length;
  const total = party.length + boxed + dead;
  const survival = total > 0 ? Math.round((100 * (total - dead)) / total) : 100;

  const copySummary = async () => {
    const md = [
      `# ${run.name} (${run.gameTitle})`,
      `- **Trainer:** ${run.trainerName || '—'} | **Badges:** ${run.badgesCount}/8 | **Outcome:** ${run.outcome ?? 'Active'}`,
      `- **Survival Rate:** ${survival}% (${party.length} Party, ${boxed} Boxed, ${dead} Dead)`,
      `- **Party:** ${party.map((p) => `${p.nickname || p.speciesName} (Lv.${p.level})`).join(', ') || 'Empty'}`,
    ].join('\n');
    await navigator.clipboard.writeText(md);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" onClick={onClose}>
      <div className="w-full max-w-lg rounded-xl border border-line bg-panel p-5 space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between">
          <div>
            <h3 className="text-lg font-bold text-ink">{run.name}</h3>
            <p className="text-xs text-ink-muted">{run.gameTitle} • Trainer {run.trainerName || '—'} • {run.badgesCount} Badges</p>
          </div>
          <button type="button" onClick={() => void copySummary()} className="inline-flex items-center gap-1 rounded-lg border border-line bg-sunken px-2.5 py-1.5 text-xs text-ink hover:bg-hover cursor-pointer">
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Copy Summary'}
          </button>
        </div>

        <div className="grid grid-cols-3 gap-2 text-center text-xs">
          <div className="rounded-lg bg-canvas border border-line p-2.5">
            <div className="text-ink-muted">Living</div>
            <div className="text-base font-semibold text-emerald-400 tabular-nums">{party.length + boxed}</div>
          </div>
          <div className="rounded-lg bg-canvas border border-line p-2.5">
            <div className="text-ink-muted">Deaths</div>
            <div className="text-base font-semibold text-rose-400 tabular-nums">{dead}</div>
          </div>
          <div className="rounded-lg bg-canvas border border-line p-2.5">
            <div className="text-ink-muted">Survival</div>
            <div className="text-base font-semibold text-sky-400 tabular-nums">{survival}%</div>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-2">
          {party.map((mon) => (
            <div key={mon.id} className="flex items-center gap-2 rounded-lg border border-line bg-canvas p-2 text-xs">
              <PokemonSprite
                speciesId={mon.speciesId}
                bodySpeciesId={mon.fusionBodySpeciesId}
                packId={run.packId}
                spriteSet={spriteSet}
                isShiny={mon.isShiny}
                alt={mon.speciesName}
                className="h-9 w-9 object-contain"
              />
              <div className="min-w-0">
                <div className="font-medium text-ink truncate">{mon.nickname || mon.speciesName}</div>
                <div className="text-[10px] text-ink-muted tabular-nums">Lv.{mon.level}</div>
              </div>
            </div>
          ))}
        </div>

        <div className="flex justify-end">
          <button type="button" onClick={onClose} className="rounded-md px-3 py-1.5 text-xs text-ink-muted hover:bg-hover cursor-pointer">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}

export function PokemonInspectorModal({
  runId,
  packId,
  bundle,
  canFuse = false,
  gameVersion,
  defaultLevelUpOverride,
  defaultTmOverride,
  pokemon,
  onClose,
  onUpdateStatus,
  onRefreshRun,
  onStartFuse,
}: {
  runId: string;
  packId?: string;
  bundle?: ReferenceBundle | null;
  canFuse?: boolean;
  gameVersion?: string;
  defaultLevelUpOverride?: string | null;
  defaultTmOverride?: string | null;
  pokemon: TrackedPokemon;
  onClose: () => void;
  onUpdateStatus: (status: PokemonStatus, deathCause?: string) => Promise<void>;
  onRefreshRun?: (run: Run) => void;
  onStartFuse?: () => void;
}) {
  const { lang, t } = useI18n();
  const [copied, setCopied] = useState(false);
  const [cause, setCause] = useState(pokemon.deathCause ?? '');
  const [levelUpOverride, setLevelUpOverride] = useState(defaultLevelUpOverride ?? '');
  const [tmOverride, setTmOverride] = useState(defaultTmOverride ?? '');
  const [detail, setDetail] = useState<import('../types').SpeciesDetail | null>(null);
  const [natureInfo, setNatureInfo] = useState<NatureInfo | null>(null);
  const [showLearnset, setShowLearnset] = useState(false);
  const labels = ['HP', 'Atk', 'Def', 'SpA', 'SpD', 'Spe'];

  const evoTargets = useMemo(() => {
    if (!bundle) return [];
    const entry = bundle.evolutions.find((e) => e.id === pokemon.speciesId);
    if (!entry) return [];
    return entry.evolvesTo
      .map((tid) => bundle.pokemon.find((p) => p.id === tid))
      .filter((p): p is NonNullable<typeof p> => Boolean(p));
  }, [bundle, pokemon.speciesId]);

  useEffect(() => {
    let active = true;
    void api
      .getSpeciesDetail(pokemon.speciesId, gameVersion, pokemon.form, levelUpOverride || null, tmOverride || null)
      .then((d) => { if (active) setDetail(d); })
      .catch(() => { if (active) setDetail(null); });
    void loadNaturesCached().then((list) => {
      if (active) setNatureInfo(list.find((n) => n.name.toLowerCase() === pokemon.nature.toLowerCase()) ?? null);
    });
    return () => { active = false; };
  }, [pokemon.speciesId, pokemon.form, pokemon.nature, gameVersion, levelUpOverride, tmOverride]);

  const copyShowdown = async () => {
    const res = await api.exportShowdown(runId, 'one', pokemon.id);
    await navigator.clipboard.writeText(res.text);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const isLiving = pokemon.status === 'Party' || pokemon.status === 'Boxed';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4" onClick={onClose}>
      <div className="w-full max-w-lg max-h-[90vh] overflow-y-auto rounded-xl border border-line bg-panel p-5 shadow-2xl" onClick={(e) => e.stopPropagation()}>
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-center gap-3">
            <PokemonSprite
              speciesId={pokemon.speciesId}
              bodySpeciesId={pokemon.fusionBodySpeciesId}
              packId={packId}
              spriteSet={bundle?.game.spriteSet}
              isShiny={pokemon.isShiny}
              alt={pokemon.speciesName}
              className="h-16 w-16 rounded-lg bg-canvas p-1 object-contain"
            />
            <div>
              <h3 className="text-lg font-semibold text-ink">
                {pokemon.nickname || pokemon.speciesName}{' '}
                <span className="text-sm font-normal text-ink-muted">
                  ({pokemon.speciesName}{pokemon.fusionBodySpeciesName ? ` / ${pokemon.fusionBodySpeciesName}` : ''})
                </span>
              </h3>
              <p className="text-xs text-ink-muted">
                Lv.{pokemon.level} • {pokemon.nature || '—'}
                {natureInfo && !natureInfo.isNeutral ? ` (+${natureInfo.increasedStat}/-${natureInfo.decreasedStat})` : ''} • {pokemon.ability || '—'} • Met: {pokemon.metLocationName}
              </p>
            </div>
          </div>
          <button type="button" onClick={() => void copyShowdown()} className="inline-flex items-center gap-1 rounded-lg border border-line bg-sunken px-2.5 py-1.5 text-xs text-ink hover:bg-hover cursor-pointer">
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? 'Copied' : 'Showdown'}
          </button>
        </div>

        {/* Evolve & Fusion Actions */}
        {isLiving && onRefreshRun && (evoTargets.length > 0 || canFuse) && (
          <div className="mt-3 flex flex-wrap items-center gap-2 rounded-lg border border-line bg-sunken p-2.5 text-xs">
            {evoTargets.map((ev) => (
              <button
                key={ev.id}
                type="button"
                onClick={async () => onRefreshRun(await api.evolvePokemon(runId, pokemon.id, ev.id))}
                className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 font-medium text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
              >
                <ArrowUpCircle className="h-3.5 w-3.5" />
                Evolve → {locName(ev.names, lang)}
              </button>
            ))}

            {pokemon.fusionBodySpeciesId ? (
              <>
                <button
                  type="button"
                  onClick={async () => onRefreshRun(await api.swapFusion(runId, pokemon.id))}
                  className="inline-flex items-center gap-1 rounded-md border border-line bg-panel px-2.5 py-1 font-medium text-ink hover:bg-hover cursor-pointer"
                >
                  <ArrowLeftRight className="h-3.5 w-3.5" /> {t.fusion.swapBtn}
                </button>
                <button
                  type="button"
                  onClick={async () => onRefreshRun(await api.splitFusion(runId, pokemon.id, true))}
                  className="inline-flex items-center gap-1 rounded-md border border-amber-500/40 bg-amber-500/15 px-2.5 py-1 font-medium text-amber-300 hover:bg-amber-500/25 cursor-pointer"
                >
                  <Unlink className="h-3.5 w-3.5" /> {t.fusion.splitBtn}
                </button>
              </>
            ) : (
              canFuse &&
              onStartFuse && (
                <button
                  type="button"
                  onClick={onStartFuse}
                  className="inline-flex items-center gap-1 rounded-md border border-emerald-500/40 bg-emerald-500/15 px-2.5 py-1 font-medium text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
                >
                  <Sparkles className="h-3.5 w-3.5" /> {t.fusion.fuseBtn}
                </button>
              )
            )}
          </div>
        )}

        <div className="mt-4 grid grid-cols-2 gap-3 text-xs">
          <div className="rounded-lg border border-line bg-canvas p-3">
            <div className="mb-1.5 font-semibold text-ink">Moves</div>
            <ul className="space-y-1 text-ink-muted">
              {pokemon.moves.length > 0 ? pokemon.moves.map((m) => <li key={m}>• {m}</li>) : <li>—</li>}
            </ul>
          </div>
          <div className="rounded-lg border border-line bg-canvas p-3">
            <div className="mb-1.5 font-semibold text-ink">IVs / EVs</div>
            <div className="grid grid-cols-3 gap-1 tabular-nums text-ink-muted">
              {labels.map((lbl, i) => (
                <div key={lbl}>
                  <span className="text-ink-subtle">{lbl}:</span> {pokemon.ivs[i] ?? 0}/{pokemon.evs[i] ?? 0}
                </div>
              ))}
            </div>
          </div>
        </div>

        {detail && (
          <div className="mt-3 rounded-lg border border-line bg-canvas p-3 text-xs space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold tabular-nums text-ink">
                Base Stats ({detail.baseStats.hp}/{detail.baseStats.atk}/{detail.baseStats.def}/{detail.baseStats.spA}/{detail.baseStats.spD}/{detail.baseStats.spe} • BST {detail.baseStats.bst})
              </span>
              <button type="button" onClick={() => setShowLearnset((v) => !v)} className="text-sky-400 hover:underline cursor-pointer">
                {showLearnset ? 'Hide Learnset' : `Learnset (${detail.levelUpMoves.length} Lv / ${detail.tmMoves.length} TM)`}
              </button>
            </div>
            {detail.evolutionChain.length > 1 && (
              <div className="pt-1">
                <div className="text-[11px] font-semibold text-ink-muted mb-1.5">Full Evolution Line</div>
                <EvolutionChainStrip chain={detail.evolutionChain} currentSpeciesId={pokemon.speciesId} />
              </div>
            )}
            {showLearnset && (
              <div className="space-y-2 pt-1">
                <div className="grid grid-cols-2 gap-2">
                  <label className="text-[11px] text-ink-muted">
                    Level-Up Gen:
                    <select value={levelUpOverride} onChange={(e) => setLevelUpOverride(e.target.value)} className="mt-0.5 w-full rounded border border-line bg-sunken px-2 py-0.5 text-[11px] text-ink">
                      {MOVESET_VERSIONS.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
                    </select>
                  </label>
                  <label className="text-[11px] text-ink-muted">
                    TM / HM Gen:
                    <select value={tmOverride} onChange={(e) => setTmOverride(e.target.value)} className="mt-0.5 w-full rounded border border-line bg-sunken px-2 py-0.5 text-[11px] text-ink">
                      {MOVESET_VERSIONS.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
                    </select>
                  </label>
                </div>
                <div className="grid grid-cols-2 gap-2 max-h-40 overflow-y-auto text-[11px] text-ink-muted">
                  <div>
                    <div className="font-semibold text-ink mb-1">Level-Up</div>
                    {detail.levelUpMoves.map((m, i) => <div key={i}>Lv.{m.level} {m.move}</div>)}
                  </div>
                  <div>
                    <div className="font-semibold text-ink mb-1">TMs / HMs</div>
                    <div>{detail.tmMoves.join(', ') || '—'}</div>
                  </div>
                </div>
              </div>
            )}
          </div>
        )}

        <div className="mt-4 flex flex-wrap items-center justify-between gap-2 border-t border-line pt-3">
          {pokemon.status !== 'Dead' ? (
            <div className="flex flex-wrap items-center gap-2">
              {onRefreshRun && (
                <button
                  type="button"
                  onClick={async () => {
                    const updated = await api.updatePokemon(runId, pokemon.id, {
                      status: pokemon.status === 'Party' ? 'Boxed' : 'Party',
                    });
                    onRefreshRun(updated);
                    onClose();
                  }}
                  className="rounded-md border border-line bg-sunken px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-hover cursor-pointer"
                >
                  Move to {pokemon.status === 'Party' ? 'PC Box' : 'Party'}
                </button>
              )}
              <input
                type="text"
                placeholder="Cause of death..."
                value={cause}
                onChange={(e) => setCause(e.target.value)}
                className="rounded-md border border-line bg-canvas px-2.5 py-1 text-xs text-ink"
              />
              <button
                type="button"
                onClick={() => void onUpdateStatus('Dead', cause || 'Fainted in battle')}
                className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-rose-500 cursor-pointer"
              >
                <Skull className="h-3.5 w-3.5" />
                Mark Dead
              </button>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => void onUpdateStatus('Boxed')}
              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 cursor-pointer"
            >
              <HeartPulse className="h-3.5 w-3.5" />
              Revive to Box
            </button>
          )}
          <button type="button" onClick={onClose} className="rounded-md px-3 py-1.5 text-xs text-ink-muted hover:bg-hover cursor-pointer">
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
