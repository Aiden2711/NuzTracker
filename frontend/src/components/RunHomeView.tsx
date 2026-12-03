import { useEffect, useMemo, useState } from 'react';
import { Award, CheckCircle2, Clock, PackageCheck, Play, Plus, RotateCcw, Skull, Sparkles, Trophy } from 'lucide-react';
import { api } from '../api';
import { locName, useI18n } from '../lib/i18n';
import type { EvolutionItemNeeded, LsGamePackSummary, Run, RunOutcome } from '../types';
import { PokemonSprite } from './PokemonSprite';

interface RunHomeViewProps {
  runs: Run[];
  activeRun: Run;
  packs: LsGamePackSummary[];
  onSelectRun: (id: string) => void;
  onOpenNewRun: () => void;
  onOpenTab: (tab: 'dashboard' | 'encounters' | 'journey' | 'battle' | 'stats') => void;
  onSetOutcome: (runId: string, outcome: RunOutcome) => Promise<void>;
}

export function RunHomeView({
  runs,
  activeRun,
  packs,
  onSelectRun,
  onOpenNewRun,
  onOpenTab,
  onSetOutcome,
}: RunHomeViewProps) {
  const { lang, t } = useI18n();
  const [evoItems, setEvoItems] = useState<EvolutionItemNeeded[]>([]);
  const packSummary = useMemo(() => packs.find((p) => p.id === activeRun.packId), [packs, activeRun.packId]);

  useEffect(() => {
    let mounted = true;
    void api
      .getEvolutionItems(activeRun.id)
      .then((list) => {
        if (mounted) setEvoItems(list);
      })
      .catch(() => {
        if (mounted) setEvoItems([]);
      });
    return () => {
      mounted = false;
    };
  }, [activeRun.id, activeRun.pokemon.length, activeRun.updatedAt]);

  const outcome = activeRun.outcome ?? 'Active';
  const party = activeRun.pokemon.filter((p) => p.status === 'Party');
  const boxed = activeRun.pokemon.filter((p) => p.status === 'Boxed');
  const dead = activeRun.pokemon.filter((p) => p.status === 'Dead');
  const caughtCount = activeRun.encounters.filter((e) => ['Caught', 'Shiny', 'Gift', 'Static'].includes(e.status)).length;
  const recentEvents = [...(activeRun.timeline ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)).slice(0, 8);

  return (
    <div className="space-y-6">
      {/* Active Run Hero Card */}
      <section
        className={`relative overflow-hidden rounded-2xl border p-5 shadow-lg ${
          outcome === 'Won'
            ? 'border-amber-500/50 bg-gradient-to-br from-amber-500/15 via-panel to-panel'
            : outcome === 'Lost'
              ? 'border-rose-500/50 bg-gradient-to-br from-rose-500/15 via-panel to-panel'
              : 'border-line bg-panel'
        }`}
      >
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-xl font-bold text-ink">{activeRun.name}</h2>
              {outcome === 'Won' && (
                <span className="inline-flex items-center gap-1 rounded-full border border-amber-400/50 bg-amber-500/20 px-2.5 py-0.5 text-xs font-bold text-amber-300">
                  <Trophy className="h-3.5 w-3.5" />
                  {t.home.hallOfFame}
                </span>
              )}
              {outcome === 'Lost' && (
                <span className="inline-flex items-center gap-1 rounded-full border border-rose-400/50 bg-rose-500/20 px-2.5 py-0.5 text-xs font-bold text-rose-300">
                  <Skull className="h-3.5 w-3.5" />
                  {t.home.lostStamp}
                </span>
              )}
              {activeRun.isRandomized && (
                <span className="inline-flex items-center gap-1 rounded-full border border-violet-500/40 bg-violet-500/15 px-2 py-0.5 text-[11px] font-medium text-violet-300">
                  <Sparkles className="h-3 w-3" /> Randomized
                </span>
              )}
            </div>
            <p className="mt-1 text-xs text-ink-muted">
              {packSummary ? locName(packSummary.names, lang, activeRun.gameTitle) : activeRun.gameTitle} • Gen {activeRun.generation} •{' '}
              {activeRun.ruleset.mode} Mode
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {outcome !== 'Won' && (
              <button
                type="button"
                onClick={() => void onSetOutcome(activeRun.id, 'Won')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/15 px-3 py-1.5 text-xs font-semibold text-amber-300 hover:bg-amber-500/25 cursor-pointer"
              >
                <Trophy className="h-3.5 w-3.5" />
                {t.home.finishWon}
              </button>
            )}
            {outcome !== 'Lost' && (
              <button
                type="button"
                onClick={() => void onSetOutcome(activeRun.id, 'Lost')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3 py-1.5 text-xs font-semibold text-rose-300 hover:bg-rose-500/25 cursor-pointer"
              >
                <Skull className="h-3.5 w-3.5" />
                {t.home.finishLost}
              </button>
            )}
            {outcome !== 'Active' && (
              <button
                type="button"
                onClick={() => void onSetOutcome(activeRun.id, 'Active')}
                className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-sunken px-3 py-1.5 text-xs font-medium text-ink hover:bg-hover cursor-pointer"
              >
                <RotateCcw className="h-3.5 w-3.5" />
                {t.home.reopenRun}
              </button>
            )}
          </div>
        </div>

        {/* Metrics & Quick Nav */}
        <div className="mt-4 grid grid-cols-2 sm:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => onOpenTab('dashboard')}
            className="rounded-xl border border-line bg-sunken p-3 text-left hover:border-emerald-500/40 transition cursor-pointer"
          >
            <div className="text-[11px] text-ink-subtle">{t.header.party}</div>
            <div className="text-lg font-bold text-ink tabular-nums">{party.length} / 6</div>
          </button>
          <button
            type="button"
            onClick={() => onOpenTab('encounters')}
            className="rounded-xl border border-line bg-sunken p-3 text-left hover:border-emerald-500/40 transition cursor-pointer"
          >
            <div className="text-[11px] text-ink-subtle">{t.stats.caught}</div>
            <div className="text-lg font-bold text-emerald-400 tabular-nums">{caughtCount}</div>
          </button>
          <button
            type="button"
            onClick={() => onOpenTab('journey')}
            className="rounded-xl border border-line bg-sunken p-3 text-left hover:border-emerald-500/40 transition cursor-pointer"
          >
            <div className="text-[11px] text-ink-subtle">{t.header.badges}</div>
            <div className="text-lg font-bold text-amber-400 tabular-nums flex items-center gap-1">
              <Award className="h-4 w-4" />
              {activeRun.badgesCount}
            </div>
          </button>
          <button
            type="button"
            onClick={() => onOpenTab('stats')}
            className="rounded-xl border border-line bg-sunken p-3 text-left hover:border-emerald-500/40 transition cursor-pointer"
          >
            <div className="text-[11px] text-ink-subtle">Box / {t.stats.deaths}</div>
            <div className="text-lg font-bold text-ink tabular-nums">
              {boxed.length} / <span className="text-rose-400">{dead.length}</span>
            </div>
          </button>
        </div>

        {/* Party preview */}
        {party.length > 0 && (
          <div className="mt-4 flex flex-wrap gap-2">
            {party.map((mon) => (
              <div
                key={mon.id}
                className="flex items-center gap-2 rounded-xl border border-line bg-sunken/80 px-2.5 py-1.5"
              >
                <PokemonSprite
                  speciesId={mon.speciesId}
                  bodySpeciesId={mon.fusionBodySpeciesId}
                  packId={activeRun.packId}
                  spriteSet={packSummary?.spriteSet}
                  isShiny={mon.isShiny}
                  alt={mon.speciesName}
                  className="h-10 w-10 object-contain"
                />
                <div className="text-xs">
                  <div className="font-semibold text-ink">{mon.nickname || mon.speciesName}</div>
                  <div className="text-[10px] text-ink-subtle tabular-nums">Lv.{mon.level}</div>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Evolution Items Needed */}
        <section className="rounded-2xl border border-line bg-panel p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-ink flex items-center gap-2">
              <PackageCheck className="h-4 w-4 text-emerald-400" />
              {t.home.evolutionItems}
            </h3>
            <span className="text-xs text-ink-subtle tabular-nums">{evoItems.length}</span>
          </div>
          {evoItems.length === 0 ? (
            <p className="text-xs text-ink-muted py-4 text-center">{t.home.noEvoItems}</p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {evoItems.map((item, idx) => (
                <div
                  key={`${item.pokemonId}-${item.toId}-${idx}`}
                  className="flex items-center justify-between gap-2 rounded-xl border border-line bg-sunken px-3 py-2 text-xs"
                >
                  <div>
                    <div className="font-semibold text-ink">
                      {locName(item.itemNames, lang, item.itemSlug)}
                      <span className="ml-1.5 rounded bg-panel px-1.5 py-0.5 text-[10px] text-ink-muted uppercase">
                        {item.kind}
                      </span>
                    </div>
                    <div className="text-[11px] text-ink-muted">
                      {item.pokemonDisplayName} ({locName(item.fromNames, lang)} → {locName(item.toNames, lang)})
                      {item.alternative && ' • branching'}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* Recent Timeline */}
        <section className="rounded-2xl border border-line bg-panel p-4 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="text-sm font-semibold text-ink flex items-center gap-2">
              <Clock className="h-4 w-4 text-sky-400" />
              {t.home.recentEvents}
            </h3>
            <button
              type="button"
              onClick={() => onOpenTab('stats')}
              className="text-xs text-emerald-400 hover:underline cursor-pointer"
            >
              {t.nav.stats} →
            </button>
          </div>
          {recentEvents.length === 0 ? (
            <p className="text-xs text-ink-muted py-4 text-center">No events recorded yet.</p>
          ) : (
            <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
              {recentEvents.map((ev) => (
                <div key={ev.id} className="flex items-start gap-2 rounded-xl border border-line bg-sunken px-3 py-2 text-xs">
                  <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                  <div className="min-w-0 flex-1">
                    <div className="text-ink">{ev.message}</div>
                    <div className="text-[10px] text-ink-subtle">{new Date(ev.createdAt).toLocaleString()}</div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Run Switcher Cards */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-ink">{t.home.title}</h3>
          <button
            type="button"
            onClick={onOpenNewRun}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            {t.header.newRun}
          </button>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {runs.map((r) => {
            const st = r.outcome ?? 'Active';
            const isSelected = r.id === activeRun.id;
            return (
              <button
                key={r.id}
                type="button"
                onClick={() => onSelectRun(r.id)}
                className={`rounded-xl border p-3.5 text-left transition cursor-pointer ${
                  isSelected
                    ? 'border-emerald-500/60 bg-emerald-500/10'
                    : 'border-line bg-panel hover:bg-sunken'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-sm text-ink truncate">{r.name}</span>
                  <span
                    className={`rounded px-1.5 py-0.5 text-[10px] font-bold uppercase ${
                      st === 'Won'
                        ? 'bg-amber-500/20 text-amber-300'
                        : st === 'Lost'
                          ? 'bg-rose-500/20 text-rose-300'
                          : 'bg-emerald-500/15 text-emerald-300'
                    }`}
                  >
                    {st}
                  </span>
                </div>
                <div className="mt-1 text-xs text-ink-muted">
                  {r.gameTitle} • {r.badgesCount} {t.header.badges} • {r.pokemon.filter((p) => p.status === 'Dead').length} {t.stats.deaths}
                </div>
                <div className="mt-2 inline-flex items-center gap-1 text-[11px] text-emerald-400">
                  <Play className="h-3 w-3" /> {t.home.continueRun}
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
