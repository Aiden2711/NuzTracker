import { useMemo, useState } from 'react';
import { Award, CheckCircle2, ChevronDown, ChevronRight, EyeOff, Map as MapIcon, Swords } from 'lucide-react';
import { api } from '../api';
import { useBlindFlight } from '../lib/BlindFlightContext';
import { locName, useI18n } from '../lib/i18n';
import type { ReferenceBundle, Run } from '../types';
import { PokemonSprite } from './PokemonSprite';

interface JourneyViewProps {
  run: Run;
  bundle: ReferenceBundle | null;
  onRefreshRun: (updated: Run) => void;
}

export function JourneyView({ run, bundle, onRefreshRun }: JourneyViewProps) {
  const { lang, t } = useI18n();
  const blind = useBlindFlight();
  const [expandedCapId, setExpandedCapId] = useState<number | null>(null);
  const [revealedIds, setRevealedIds] = useState<Record<number, boolean>>({});

  const dexMap = useMemo(() => new Map((bundle?.pokemon ?? []).map((p) => [p.id, p])), [bundle]);

  if (!bundle) {
    return <div className="p-8 text-center text-sm text-ink-muted">{t.common.loading}</div>;
  }

  const caps = bundle.levelCaps.filter(
    (c) => run.ruleset.includeKanto || c.region?.toLowerCase() !== 'kanto',
  );
  const defeatedIds = new Set((run.defeatedBosses ?? []).map((d) => d.bossId));
  const party = run.pokemon.filter((p) => p.status === 'Party');
  const capDist = run.ruleset.teamCapDistance ?? 0;

  const trainersByCapId = new Map<number, typeof bundle.trainers[string]>();
  for (const list of Object.values(bundle.trainers)) {
    for (const tr of list) {
      if (tr.levelCapId != null) {
        const arr = trainersByCapId.get(tr.levelCapId) ?? [];
        arr.push(tr);
        trainersByCapId.set(tr.levelCapId, arr);
      }
    }
  }

  const beatenCount = caps.filter((c) => defeatedIds.has(`ls-${c.id}`)).length;
  const nextCap = caps.find((c) => !defeatedIds.has(`ls-${c.id}`));

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-bold text-ink flex items-center gap-2">
            <MapIcon className="h-5 w-5 text-emerald-400" />
            {t.journey.title}
          </h2>
          <p className="text-xs text-ink-muted">
            {beatenCount} / {caps.length} bosses defeated
            {nextCap?.max_level ? ` • ${t.journey.nextCap}: ${locName(nextCap.names, lang)} (Lv.${nextCap.max_level}${capDist ? ` +${capDist}` : ''})` : ''}
          </p>
        </div>
      </div>

      {/* Progress Strip */}
      <div className="rounded-2xl border border-line bg-panel p-4 space-y-2">
        <div className="h-2.5 w-full overflow-hidden rounded-full bg-sunken">
          <div
            className="h-full bg-emerald-500 transition-all"
            style={{ width: `${caps.length > 0 ? Math.round((100 * beatenCount) / caps.length) : 0}%` }}
          />
        </div>
        <div className="flex flex-wrap gap-1.5 pt-1">
          {caps.map((cap) => {
            const done = defeatedIds.has(`ls-${cap.id}`);
            return (
              <span
                key={cap.id}
                className={`rounded px-2 py-0.5 text-[10px] font-medium tabular-nums ${
                  done ? 'bg-emerald-500/20 text-emerald-300 border border-emerald-500/30' : 'bg-sunken text-ink-subtle border border-line'
                }`}
              >
                {locName(cap.names, lang)} {cap.max_level ? `(${cap.max_level})` : ''}
              </span>
            );
          })}
        </div>
      </div>

      {/* Boss Cards */}
      <div className="space-y-3">
        {caps.map((cap) => {
          const bossKey = `ls-${cap.id}`;
          const isDefeated = defeatedIds.has(bossKey);
          const isOpen = expandedCapId === cap.id;
          const trainers = trainersByCapId.get(cap.id) ?? [];
          const hiddenByBlind = blind.active && !isDefeated && !revealedIds[cap.id];
          const effectiveLimit = (cap.max_level ?? 100) + capDist;
          const overCapParty = !isDefeated && cap.max_level ? party.filter((p) => p.level > effectiveLimit) : [];

          return (
            <div
              key={cap.id}
              className={`rounded-2xl border transition ${
                isDefeated ? 'border-emerald-500/40 bg-emerald-500/5' : 'border-line bg-panel'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-3 p-4">
                <button
                  type="button"
                  onClick={() => setExpandedCapId(isOpen ? null : cap.id)}
                  className="flex items-center gap-3 text-left cursor-pointer"
                >
                  {isOpen ? <ChevronDown className="h-4 w-4 text-emerald-400" /> : <ChevronRight className="h-4 w-4 text-ink-subtle" />}
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-sm text-ink">{locName(cap.names, lang)}</span>
                      {cap.badge && (
                        <span className="inline-flex items-center gap-1 rounded bg-amber-500/15 px-1.5 py-0.5 text-[10px] font-medium text-amber-300">
                          <Award className="h-3 w-3" /> {locName(cap.badge, lang)}
                        </span>
                      )}
                      {overCapParty.length > 0 && (
                        <span className="rounded bg-rose-500/20 px-1.5 py-0.5 text-[10px] font-semibold text-rose-300">
                          {overCapParty.length} over Lv.{effectiveLimit}
                        </span>
                      )}
                    </div>
                    <div className="text-xs text-ink-muted">
                      {locName(cap.location, lang)} {cap.max_level ? `• Cap Lv.${cap.max_level}` : ''}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={async () => onRefreshRun(await api.toggleBossDefeated(run.id, bossKey))}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-xs font-semibold cursor-pointer ${
                    isDefeated
                      ? 'border-emerald-500/50 bg-emerald-600 text-white hover:bg-emerald-500'
                      : 'border-line bg-sunken text-ink hover:bg-hover'
                  }`}
                >
                  <CheckCircle2 className="h-3.5 w-3.5" />
                  {isDefeated ? t.journey.defeated : t.journey.markDefeated}
                </button>
              </div>

              {isOpen && (
                <div className="border-t border-line p-4 space-y-3 bg-sunken/30">
                  {hiddenByBlind ? (
                    <div className="flex items-center justify-between gap-2 text-xs text-violet-300">
                      <span className="inline-flex items-center gap-1.5">
                        <EyeOff className="h-4 w-4" /> Team details hidden in Blind Flight until defeated.
                      </span>
                      {!blind.locked && (
                        <button
                          type="button"
                          onClick={() => setRevealedIds((p) => ({ ...p, [cap.id]: true }))}
                          className="rounded border border-violet-500/40 px-2 py-1 text-[11px] hover:bg-violet-500/15 cursor-pointer"
                        >
                          Peek Anyway
                        </button>
                      )}
                    </div>
                  ) : trainers.length === 0 ? (
                    <p className="text-xs text-ink-muted">No trainer team details in this pack.</p>
                  ) : (
                    trainers.map((tr, ti) => (
                      <div key={ti} className="space-y-2">
                        <div className="text-xs font-semibold text-ink flex items-center gap-1.5">
                          <Swords className="h-3.5 w-3.5 text-amber-400" />
                          {locName(tr.name, lang)} {tr.variant ? `(${tr.variant})` : ''}
                        </div>
                        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                          {tr.team.map((tm, mi) => {
                            const sp = dexMap.get(tm.pokemonId);
                            const body = tm.bodyId ? dexMap.get(tm.bodyId) : undefined;
                            return (
                              <div key={mi} className="flex items-start gap-2.5 rounded-xl border border-line bg-panel p-2.5 text-xs">
                                <PokemonSprite
                                  speciesId={tm.pokemonId}
                                  bodySpeciesId={tm.bodyId}
                                  packId={bundle.game.id}
                                  spriteSet={bundle.game.spriteSet}
                                  alt={sp ? locName(sp.names, lang) : `#${tm.pokemonId}`}
                                  className="h-10 w-10 object-contain shrink-0"
                                />
                                <div className="min-w-0">
                                  <div className="font-semibold text-ink truncate">
                                    {sp ? locName(sp.names, lang) : `#${tm.pokemonId}`}
                                    {body ? ` / ${locName(body.names, lang)}` : ''} • Lv.{tm.level}
                                  </div>
                                  {tm.ability && <div className="text-[10px] text-ink-subtle">Ability: {tm.ability}</div>}
                                  {tm.item && <div className="text-[10px] text-amber-300">@ {tm.item}</div>}
                                  {tm.moves && tm.moves.length > 0 && (
                                    <div className="mt-1 text-[10px] text-ink-muted">{tm.moves.join(' / ')}</div>
                                  )}
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    ))
                  )}
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
