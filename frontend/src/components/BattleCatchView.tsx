import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Calculator, Radio, ShieldAlert, Swords } from 'lucide-react';
import { computeCatchChance, getBallIdsForGame, isUltraBeast, STATUS_IDS, type BallId, type StatusId } from '../lib/catchrate';
import { computeDefenseMultipliers, getTypesForGeneration, teamOffensiveCoverage } from '../lib/effectiveness';
import { computeFusionStats, computeFusionTypes, fusionCatchBaseRate } from '../lib/fusion';
import { locName, typeChipStyle, useI18n } from '../lib/i18n';
import { useBlindFlight } from '../lib/BlindFlightContext';
import type { BattleOpponent, ReferenceBundle, Run } from '../types';
import { getBallSpriteUrl } from '../utils/sprites';
import { PokemonSprite } from './PokemonSprite';

interface BattleCatchViewProps {
  run: Run;
  bundle: ReferenceBundle | null;
  liveOpponent: BattleOpponent | null;
}

const EXPLOSION_RISK_SPECIES = new Set([74, 75, 76, 81, 82, 88, 89, 92, 93, 94, 100, 101, 109, 110, 204, 205, 222, 274, 275, 299, 322, 323, 337, 338, 343, 344, 362, 374, 375, 376, 377, 425, 426, 434, 435, 436, 437, 446, 462, 476, 482, 524, 525, 526, 568, 569, 597, 598, 615, 771, 774]);

function throwsNeeded(chance: number, targetProb: number): number | null {
  if (chance >= 1) return 1;
  if (chance <= 0) return null;
  return Math.max(1, Math.ceil(Math.log(1 - targetProb) / Math.log(1 - chance)));
}

export function BattleCatchView({ run, bundle, liveOpponent }: BattleCatchViewProps) {
  const { lang, t } = useI18n();
  const blind = useBlindFlight();
  const [followLive, setFollowLive] = useState(true);
  const [search, setSearch] = useState('');
  const [speciesId, setSpeciesId] = useState<number>(bundle?.pokemon[0]?.id ?? 25);
  const [bodyId, setBodyId] = useState<number | ''>('');
  const [hpPercent, setHpPercent] = useState(100);
  const [wildLevel, setWildLevel] = useState(15);
  const [ownLevel, setOwnLevel] = useState(18);
  const [turn, setTurn] = useState(1);
  const [status, setStatus] = useState<StatusId>('none');
  const [selectedBall, setSelectedBall] = useState<BallId>('poke');
  const [conditionMet, setConditionMet] = useState(true);
  const [lastBall, setLastBall] = useState(false);
  const [gameCleared, setGameCleared] = useState(false);

  const party = run.pokemon.filter((p) => p.status === 'Party');
  const dexOwned = useMemo(
    () => new Set(run.pokemon.filter((p) => p.status !== 'Released').map((p) => p.speciesId)).size,
    [run.pokemon],
  );

  useEffect(() => {
    if (!followLive || !liveOpponent) return;
    setSpeciesId(liveOpponent.species);
    setWildLevel(Math.max(1, liveOpponent.level));
    const pct = liveOpponent.maxHp > 0 ? Math.max(1, Math.round((100 * liveOpponent.hp) / liveOpponent.maxHp)) : 100;
    setHpPercent(pct);
    setStatus(liveOpponent.status ?? 'none');
  }, [followLive, liveOpponent]);

  useEffect(() => {
    const lead = party[0];
    if (lead) setOwnLevel(Math.max(1, lead.level));
  }, [party]);

  const dexMap = useMemo(() => new Map((bundle?.pokemon ?? []).map((p) => [p.id, p])), [bundle]);
  const headSp = dexMap.get(speciesId) ?? bundle?.pokemon[0];
  const bodySp = bodyId !== '' ? dexMap.get(Number(bodyId)) : undefined;

  const filteredDex = useMemo(() => {
    const list = bundle?.pokemon ?? [];
    const q = search.trim().toLowerCase();
    if (!q) return list.slice(0, 150);
    return list.filter((p) => locName(p.names, lang).toLowerCase().includes(q) || String(p.id) === q).slice(0, 150);
  }, [bundle, search, lang]);

  if (!bundle || !headSp) {
    return <div className="p-8 text-center text-sm text-ink-muted">{t.common.loading}</div>;
  }

  const effectiveCatchEngine =
    bundle.game.catchEngine ??
    (bundle.game.versionGroup === 'infinite-fusion' ? 'infinite-fusion' : bundle.game.versionGroup);

  const balls = getBallIdsForGame(bundle.dataGeneration, effectiveCatchEngine, bundle.game.missingBalls);

  const targetTypes = bodySp ? computeFusionTypes(headSp, bodySp) : headSp.types;
  const targetStats = bodySp ? computeFusionStats(headSp, bodySp) : headSp.stats;
  const headRate = bundle.catchRates[String(headSp.id)] ?? 45;
  const bodyRate = bodySp ? (bundle.catchRates[String(bodySp.id)] ?? 45) : headRate;
  const baseRate = bodySp ? fusionCatchBaseRate(headRate, bodyRate) : headRate;
  const weightKg = ((headSp.weight ?? 20) + (bodySp?.weight ?? 0)) / (bodySp ? 2 : 1);

  const buildCatchInput = (ball: BallId) => ({
    baseRate,
    weight: weightKg,
    hpPercent,
    level: wildLevel,
    ball,
    conditionMet,
    status,
    types: targetTypes,
    turn,
    ownLevel,
    isFusion: Boolean(bodySp),
    baseSpeed: targetStats['Init.'],
    speciesId: headSp.id,
    lastBall,
    dexOwned,
    ultraBeast: isUltraBeast(headSp.id),
    badges: run.badgesCount,
    gameCleared,
  });

  const activeResult = computeCatchChance(bundle.dataGeneration, buildCatchInput(selectedBall), effectiveCatchEngine);

  const rankedBalls = balls
    .map((ball) => ({ ball, res: computeCatchChance(bundle.dataGeneration, buildCatchInput(ball), effectiveCatchEngine) }))
    .sort((a, b) => b.res.chance - a.res.chance);

  const genTypes = getTypesForGeneration(bundle.dataGeneration);
  const defMults = computeDefenseMultipliers(bundle.effectiveness, targetTypes, genTypes);
  const weaknesses = genTypes.filter((tp) => defMults[tp] > 1).sort((a, b) => defMults[b] - defMults[a]);
  const resists = genTypes.filter((tp) => defMults[tp] < 1).sort((a, b) => defMults[a] - defMults[b]);
  const partyTypes = [...new Set(party.flatMap((p) => p.types.map((tp) => tp.toLowerCase())))];
  const offCov = teamOffensiveCoverage(bundle.effectiveness, partyTypes, targetTypes);

  const canFuse = Boolean(bundle.game.fusion || run.ruleset.fuseEverything);
  const selfDestructRisk = EXPLOSION_RISK_SPECIES.has(headSp.id) || (bodySp && EXPLOSION_RISK_SPECIES.has(bodySp.id));
  const t90 = throwsNeeded(activeResult.chance, 0.9);
  const t99 = throwsNeeded(activeResult.chance, 0.99);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-ink flex items-center gap-2">
          <Swords className="h-5 w-5 text-emerald-400" />
          {t.battle.title}
        </h2>

        {liveOpponent && (
          <div className="flex items-center gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3 py-1.5 text-xs">
            <Radio className="h-3.5 w-3.5 text-emerald-400 animate-pulse" />
            <span className="font-semibold text-ink">
              {t.battle.liveFollow}: {locName(dexMap.get(liveOpponent.species)?.names, lang, `#${liveOpponent.species}`)} Lv.{liveOpponent.level} ({liveOpponent.hp}/{liveOpponent.maxHp} HP)
            </span>
            <label className="inline-flex items-center gap-1 cursor-pointer text-ink-muted">
              <input type="checkbox" checked={followLive} onChange={(e) => setFollowLive(e.target.checked)} />
              Auto-follow
            </label>
          </div>
        )}
      </div>

      {/* Target Picker */}
      <section className="rounded-2xl border border-line bg-panel p-4 space-y-3">
        <div className="flex flex-wrap items-center gap-3">
          <PokemonSprite
            speciesId={headSp.id}
            bodySpeciesId={bodySp?.id}
            packId={bundle.game.id}
            spriteSet={bundle.game.spriteSet}
            alt={locName(headSp.names, lang)}
            className="h-16 w-16 rounded-xl bg-canvas p-1 object-contain"
          />
          <div className="flex-1 min-w-[200px] grid gap-2 sm:grid-cols-3">
            <input
              type="text"
              placeholder="Filter Pokémon…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="rounded-lg border border-line bg-sunken px-3 py-2 text-xs text-ink"
            />
            <select
              value={speciesId}
              onChange={(e) => {
                setFollowLive(false);
                setSpeciesId(Number(e.target.value));
              }}
              className="rounded-lg border border-line bg-sunken px-3 py-2 text-xs text-ink"
            >
              {filteredDex.map((p) => (
                <option key={p.id} value={p.id}>
                  #{p.id} {locName(p.names, lang)}
                </option>
              ))}
            </select>
            {canFuse && (
              <select
                value={bodyId}
                onChange={(e) => setBodyId(e.target.value ? Number(e.target.value) : '')}
                className="rounded-lg border border-line bg-sunken px-3 py-2 text-xs text-ink"
              >
                <option value="">No Fusion Body</option>
                {bundle.pokemon.slice(0, 420).map((p) => (
                  <option key={p.id} value={p.id}>
                    Body: #{p.id} {locName(p.names, lang)}
                  </option>
                ))}
              </select>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex flex-wrap items-center gap-2">
            {!blind.hideTypes ? (
              targetTypes.map((tp, idx) => (
                <span key={`${tp}-${idx}`} style={typeChipStyle(tp)} className="rounded px-2 py-0.5 text-[11px] font-bold uppercase">
                  {tp}
                </span>
              ))
            ) : (
              <span className="rounded bg-violet-500/20 px-2 py-0.5 text-[11px] text-violet-300">
                Types hidden (Blind Flight)
              </span>
            )}
            <span className="text-ink-muted tabular-nums">
              Base Catch Rate: <strong>{baseRate}</strong> • BST: <strong>{targetStats.Summe}</strong> • Spe: <strong>{targetStats['Init.']}</strong>
            </span>
          </div>

          {selfDestructRisk && (
            <span className="inline-flex items-center gap-1 rounded-full border border-rose-500/40 bg-rose-500/15 px-2.5 py-1 text-[11px] font-semibold text-rose-300">
              <AlertTriangle className="h-3.5 w-3.5" />
              {t.battle.selfDestructWarning}
            </span>
          )}
        </div>
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        {/* Catch Rate Calculator */}
        <section className="rounded-2xl border border-line bg-panel p-4 space-y-4">
          <h3 className="text-sm font-semibold text-ink flex items-center gap-2">
            <Calculator className="h-4 w-4 text-emerald-400" />
            {t.battle.calcTitle}
          </h3>

          <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-xs">
            <div>
              <label className="block text-ink-muted mb-1">{t.battle.hpPct}: {hpPercent}%</label>
              <input
                type="range"
                min={1}
                max={100}
                value={hpPercent}
                onChange={(e) => setHpPercent(Number(e.target.value))}
                className="w-full accent-emerald-500"
              />
            </div>
            <div>
              <label className="block text-ink-muted mb-1">{t.battle.wildLevel}</label>
              <input type="number" min={1} max={100} value={wildLevel} onChange={(e) => setWildLevel(Number(e.target.value))} className="w-full rounded-lg border border-line bg-sunken px-2.5 py-1.5 text-ink" />
            </div>
            <div>
              <label className="block text-ink-muted mb-1">{t.battle.ownLevel}</label>
              <input type="number" min={1} max={100} value={ownLevel} onChange={(e) => setOwnLevel(Number(e.target.value))} className="w-full rounded-lg border border-line bg-sunken px-2.5 py-1.5 text-ink" />
            </div>
            <div>
              <label className="block text-ink-muted mb-1">{t.battle.turn}</label>
              <input type="number" min={1} max={99} value={turn} onChange={(e) => setTurn(Number(e.target.value))} className="w-full rounded-lg border border-line bg-sunken px-2.5 py-1.5 text-ink" />
            </div>
            <div>
              <label className="block text-ink-muted mb-1">{t.battle.status}</label>
              <select value={status} onChange={(e) => setStatus(e.target.value as StatusId)} className="w-full rounded-lg border border-line bg-sunken px-2 py-1.5 text-ink capitalize">
                {STATUS_IDS.map((s) => (
                  <option key={s} value={s}>{s}</option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-ink-muted mb-1">{t.battle.ball}</label>
              <select value={selectedBall} onChange={(e) => setSelectedBall(e.target.value as BallId)} className="w-full rounded-lg border border-line bg-sunken px-2 py-1.5 text-ink capitalize">
                {balls.map((b) => (
                  <option key={b} value={b}>{b} Ball</option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap gap-4 text-xs text-ink-muted">
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={conditionMet} onChange={(e) => setConditionMet(e.target.checked)} />
              {t.battle.conditionMet}
            </label>
            <label className="inline-flex items-center gap-1.5 cursor-pointer">
              <input type="checkbox" checked={lastBall} onChange={(e) => setLastBall(e.target.checked)} />
              {t.battle.lastBall}
            </label>
            {effectiveCatchEngine === 'cfru' && (
              <label className="inline-flex items-center gap-1.5 cursor-pointer">
                <input type="checkbox" checked={gameCleared} onChange={(e) => setGameCleared(e.target.checked)} />
                {t.battle.gameCleared}
              </label>
            )}
          </div>

          <div className="rounded-xl border border-line bg-sunken p-4 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <img src={getBallSpriteUrl(selectedBall)} alt={selectedBall} className="h-9 w-9 object-contain" />
              <div>
                <div className="text-xs text-ink-muted">{t.battle.chancePerThrow}</div>
                <div className="text-2xl font-bold text-emerald-400 tabular-nums">
                  {activeResult.guaranteed
                    ? t.battle.guaranteed
                    : `${(activeResult.chance * 100).toFixed(1)}%`}
                </div>
                <div className="text-[11px] text-ink-subtle tabular-nums">
                  Ball {activeResult.ballText} • Status {activeResult.statusText}
                  {activeResult.levelText ? ` • Lv ${activeResult.levelText}` : ''}
                  {activeResult.penaltyText ? ` • Penalty ${activeResult.penaltyText}` : ''}
                </div>
              </div>
            </div>
            <div className="text-right text-xs text-ink-muted tabular-nums">
              <div>{t.battle.throws90}: <strong>{t90 ?? '∞'}</strong></div>
              <div>{t.battle.throws99}: <strong>{t99 ?? '∞'}</strong></div>
            </div>
          </div>

          <div className="grid max-h-48 grid-cols-2 sm:grid-cols-3 gap-1.5 overflow-y-auto pr-1 text-xs">
            {rankedBalls.map(({ ball, res }) => (
              <button
                key={ball}
                type="button"
                onClick={() => setSelectedBall(ball)}
                className={`flex items-center justify-between gap-1.5 rounded-lg border px-2 py-1.5 cursor-pointer ${
                  selectedBall === ball ? 'border-emerald-500 bg-emerald-500/15 text-ink' : 'border-line bg-sunken text-ink-muted hover:text-ink'
                }`}
              >
                <span className="inline-flex items-center gap-1.5 capitalize truncate">
                  <img src={getBallSpriteUrl(ball)} alt={ball} className="h-4 w-4 object-contain" />
                  {ball}
                </span>
                <span className="font-semibold tabular-nums">
                  {res.guaranteed ? '100%' : `${(res.chance * 100).toFixed(1)}%`}
                </span>
              </button>
            ))}
          </div>
        </section>

        {/* Battle Scout */}
        <section className="rounded-2xl border border-line bg-panel p-4 space-y-4">
          <h3 className="text-sm font-semibold text-ink flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 text-amber-400" />
            {t.battle.scoutTitle}
          </h3>

          {blind.hideTypes ? (
            <div className="rounded-xl border border-violet-500/30 bg-violet-500/10 p-6 text-center text-xs text-violet-300">
              Opponent type matchups are hidden while Blind Flight Hide Types is active.
            </div>
          ) : (
            <>
              <div>
                <div className="text-xs font-semibold text-ink-muted mb-1.5">Weak Against (hit this target with):</div>
                <div className="flex flex-wrap gap-1.5">
                  {weaknesses.map((tp) => (
                    <span key={tp} style={typeChipStyle(tp)} className="rounded px-2 py-0.5 text-[11px] font-bold uppercase tabular-nums">
                      {tp} {defMults[tp]}×
                    </span>
                  ))}
                  {weaknesses.length === 0 && <span className="text-xs text-ink-subtle">No weaknesses</span>}
                </div>
              </div>

              <div>
                <div className="text-xs font-semibold text-ink-muted mb-1.5">Resists / Immune:</div>
                <div className="flex flex-wrap gap-1.5">
                  {resists.map((tp) => (
                    <span key={tp} style={typeChipStyle(tp)} className="rounded px-2 py-0.5 text-[11px] font-bold uppercase tabular-nums opacity-80">
                      {tp} {defMults[tp]}×
                    </span>
                  ))}
                </div>
              </div>

              {party.length > 0 && (
                <div className="rounded-xl border border-line bg-sunken p-3 text-xs space-y-1">
                  <div className="font-semibold text-ink">Your Party STAB Coverage vs Target</div>
                  <div className="text-ink-muted">
                    {offCov.gaps.length === 0
                      ? 'Your party hits all target typings super-effectively!'
                      : `No party STAB super-effective against: ${offCov.gaps.join(', ')}`}
                  </div>
                </div>
              )}
            </>
          )}

          <div className="rounded-xl border border-line bg-sunken p-3 space-y-2 text-xs">
            <div className="font-semibold text-ink">Base Stats Profile</div>
            <div className="grid grid-cols-6 gap-2 text-center tabular-nums">
              {[
                ['HP', targetStats.KP],
                ['Atk', targetStats['Ang.']],
                ['Def', targetStats['Vert.']],
                ['SpA', targetStats['Sp.-A.']],
                ['SpD', targetStats['Sp.-V.']],
                ['Spe', targetStats['Init.']],
              ].map(([lbl, val]) => (
                <div key={String(lbl)} className="rounded bg-panel border border-line p-1.5">
                  <div className="text-[10px] text-ink-subtle">{lbl}</div>
                  <div className="font-bold text-ink">{val}</div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </div>
    </div>
  );
}
