import { useEffect, useMemo, useState } from 'react';
import { AlertTriangle, Check, Copy, EyeOff, ShieldCheck, Swords, Zap } from 'lucide-react';
import { api } from '../api';
import { useBlindFlight } from '../lib/BlindFlightContext';
import type { BossesResponse, BossMatchupResult, LsGamePackSummary, Run, TypeCoverageResult } from '../types';
import { getSpriteUrl, TYPE_COLORS } from '../utils/sprites';
import { BossPrepNotes } from './BossPrepNotes';
import { DamageCalculator } from './DamageCalculator';
import { TeamCoverage } from './TeamCoverage';

const BOSS_CATEGORIES = ['All', 'Gym', 'Evil Team', 'Elite Four', 'Champion'];

interface StrategyViewProps {
  run: Run;
  game?: LsGamePackSummary;
  onSaveBossNotes: (bossId: string, notes: string) => Promise<void>;
}

export function StrategyView({ run, game, onSaveBossNotes }: StrategyViewProps) {
  const blind = useBlindFlight();
  const [bosses, setBosses] = useState<BossesResponse | null>(null);
  const [blindPeek, setBlindPeek] = useState<Record<string, boolean>>({});
  const [category, setCategory] = useState('All');
  const [selectedBossId, setSelectedBossId] = useState<string>('');
  const [matchupResult, setMatchupResult] = useState<{ bossId: string; data: BossMatchupResult }>();
  const [coverage, setCoverage] = useState<TypeCoverageResult | null>(null);
  const [sandboxSelection, setSandboxSelection] = useState<string[] | null>(null);
  const [scope, setScope] = useState<'party' | 'box' | 'all'>('party');
  const [showdownText, setShowdownText] = useState('');
  const [copied, setCopied] = useState(false);

  const living = useMemo(() => run.pokemon.filter((mon) => mon.status === 'Party' || mon.status === 'Boxed'), [run.pokemon]);
  const sandboxTeam = useMemo(() => sandboxSelection
    ? living.filter((mon) => sandboxSelection.includes(mon.id))
    : living.filter((mon) => mon.status === 'Party'), [living, sandboxSelection]);
  const sandboxIds = useMemo(() => sandboxTeam.map((mon) => mon.id), [sandboxTeam]);
  const matchup = matchupResult?.bossId === selectedBossId ? matchupResult.data : undefined;

  useEffect(() => {
    let active = true;
    void api.getBosses(run.id).then((res) => {
      if (!active) return;
      setBosses(res);
      const next = res.bosses.find((boss) => boss.badgeIndex > run.badgesCount) ?? res.bosses[0];
      setSelectedBossId((id) => res.bosses.some((boss) => boss.id === id) ? id : next?.id ?? '');
    }).catch(() => { if (active) setBosses(null); });
    return () => { active = false; };
  }, [run.id, run.badgesCount, run.packId]);

  useEffect(() => {
    if (!selectedBossId) return;
    let active = true;
    void api.getBossMatchup(run.id, selectedBossId, sandboxIds)
      .then((data) => { if (active) setMatchupResult({ bossId: selectedBossId, data }); })
      .catch(() => { if (active) setMatchupResult(undefined); });
    return () => { active = false; };
  }, [run.id, selectedBossId, sandboxIds]);

  useEffect(() => {
    let active = true;
    void api.getTypeCoverage(run.id, sandboxIds)
      .then((data) => { if (active) setCoverage(data); })
      .catch(() => { if (active) setCoverage(null); });
    return () => { active = false; };
  }, [run.id, sandboxIds]);

  useEffect(() => {
    void api.exportShowdown(run.id, scope).then((r) => setShowdownText(r.text)).catch(() => setShowdownText(''));
  }, [run.id, scope, run.pokemon]);

  const toggleSandboxMon = (id: string) => {
    if (sandboxIds.includes(id)) setSandboxSelection(sandboxIds.filter((member) => member !== id));
    else if (sandboxIds.length < 6) setSandboxSelection([...sandboxIds, id]);
  };

  const copyShowdown = async () => {
    await navigator.clipboard.writeText(showdownText);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  const visibleBosses = (bosses?.bosses ?? []).filter(
    (b) => category === 'All' || (b.category ?? 'Gym') === category
  );
  const selectedBoss = bosses?.bosses.find((b) => b.id === selectedBossId) ?? null;
  const hideBossMoves = !!selectedBoss && blind.active && !blindPeek[selectedBoss.id] &&
    selectedBoss.badgeIndex > run.badgesCount && !(run.defeatedBosses ?? []).some((boss) => boss.bossId === selectedBoss.id);

  return (
    <div className="space-y-8">
      {/* Teambuilder Bar */}
      <section className="rounded-xl border border-[#232c40] bg-[#111622] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold text-slate-100">
            Teambuilder Sandbox ({sandboxIds.length}/6)
          </h2>
          <button
            type="button"
            onClick={() => setSandboxSelection(null)}
            className="text-xs text-sky-400 hover:underline cursor-pointer"
          >
            Reset to Active Party
          </button>
        </div>

        {living.length === 0 ? (
          <p className="text-xs text-slate-400">Import a save file to build and test teams from your Party and PC Box.</p>
        ) : (
          <div className="flex flex-wrap gap-1.5">
            {living.map((mon) => {
              const active = sandboxIds.includes(mon.id);
              return (
                <button
                  key={mon.id}
                  type="button"
                  onClick={() => toggleSandboxMon(mon.id)}
                  className={`inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1 text-xs transition cursor-pointer ${
                    active
                      ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                      : 'border-[#232c40] bg-[#0b0e14] text-slate-400 hover:bg-[#161c2c]'
                  }`}
                >
                  <img src={getSpriteUrl(mon.speciesId, mon.isShiny)} alt="" className="h-5 w-5 object-contain" />
                  <span>{mon.nickname || mon.speciesName}</span>
                  <span className="text-[10px] opacity-75 tabular-nums">Lv.{mon.level}</span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Boss Selector & Matchup Stack-Up */}
      <section className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-100">
            <Swords className="h-4 w-4 text-amber-400" />
            Boss Encounters &amp; Matchup Analyzer
          </h2>
          <div className="flex flex-wrap gap-1.5">
            {BOSS_CATEGORIES.map((cat) => (
              <button
                key={cat}
                type="button"
                onClick={() => setCategory(cat)}
                className={`rounded-md px-2.5 py-1 text-xs font-medium cursor-pointer ${
                  category === cat ? 'bg-emerald-600 text-white' : 'bg-[#161c2c] text-slate-300 hover:bg-slate-800'
                }`}
              >
                {cat}
              </button>
            ))}
          </div>
        </div>

        {!bosses?.hasPack ? (
          <div className="rounded-xl border border-dashed border-[#232c40] p-6 text-sm text-slate-400">
            No curated boss guide pack for <strong className="text-slate-200">{run.gameTitle}</strong> yet — type coverage and Showdown export below still work normally.
          </div>
        ) : (
          <div className="grid gap-4 lg:grid-cols-12">
            {/* Boss List */}
            <div className="lg:col-span-4 max-h-[540px] overflow-y-auto space-y-2 pr-1">
              {visibleBosses.map((b) => {
                const cleared = b.badgeIndex <= run.badgesCount;
                const isSelected = b.id === selectedBossId;
                return (
                  <button
                    key={b.id}
                    type="button"
                    onClick={() => setSelectedBossId(b.id)}
                    className={`w-full rounded-xl border p-3 text-left transition cursor-pointer ${
                      isSelected
                        ? 'border-emerald-500/70 bg-emerald-500/10'
                        : cleared
                        ? 'border-[#232c40]/70 bg-[#111622]/50 opacity-75 hover:opacity-100'
                        : 'border-[#232c40] bg-[#111622] hover:border-slate-600'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <div className="font-semibold text-sm text-slate-100">{b.name}</div>
                        <div className="text-xs text-slate-400">{b.title}</div>
                      </div>
                      <div className="text-right">
                        <span className="rounded bg-[#161c2c] px-2 py-0.5 text-[11px] font-semibold tabular-nums text-sky-300">
                          Cap Lv.{b.levelCap}
                        </span>
                        <div className="mt-1 text-[10px] text-slate-500">
                          {b.category ?? 'Gym'} {cleared ? '• Cleared' : ''}
                        </div>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected Boss Matchup Detail */}
            <div className="lg:col-span-8 rounded-xl border border-[#232c40] bg-[#111622] p-5 space-y-4">
              {selectedBoss && matchup ? (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[#232c40] pb-3">
                    <div>
                      <h3 className="text-lg font-bold text-slate-100">{selectedBoss.name}</h3>
                      <p className="text-xs text-slate-400">
                        {selectedBoss.title} • Level Cap {selectedBoss.levelCap}
                      </p>
                    </div>
                    <div className={`rounded-lg border px-3 py-1.5 text-xs font-semibold tabular-nums ${
                      matchup.readinessScore >= 80
                        ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
                        : matchup.readinessScore >= 50
                        ? 'border-amber-500/40 bg-amber-500/10 text-amber-300'
                        : 'border-rose-500/40 bg-rose-500/10 text-rose-300'
                    }`}>
                      Readiness: {matchup.readinessScore}%
                    </div>
                  </div>

                  {matchup.warnings.length > 0 && (
                    <div className="rounded-lg border border-rose-500/30 bg-rose-500/10 p-3 space-y-1 text-xs text-rose-200">
                      {matchup.warnings.map((w, i) => (
                        <div key={i} className="flex items-center gap-1.5">
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-rose-400" />
                          <span>{w}</span>
                        </div>
                      ))}
                    </div>
                  )}

                  {hideBossMoves ? (
                    <div className="rounded-xl border border-violet-500/30 bg-violet-500/10 p-6 text-center space-y-2 text-xs text-violet-200">
                      <EyeOff className="h-5 w-5 mx-auto text-violet-400" />
                      <p>Boss team details are masked while Blind Flight is active.</p>
                      {!blind.locked && (
                        <button
                          type="button"
                          onClick={() => setBlindPeek((p) => ({ ...p, [selectedBoss.id]: true }))}
                          className="rounded-lg border border-violet-400/50 px-3 py-1 text-[11px] hover:bg-violet-500/20 cursor-pointer"
                        >
                          Peek Anyway
                        </button>
                      )}
                    </div>
                  ) : (
                  <div className="space-y-3">
                    {selectedBoss.team.map((bm, i) => {
                      const row = matchup.breakdown[i];
                      return (
                        <div key={`${bm.species}-${i}`} className="rounded-xl border border-[#232c40] bg-[#0b0e14] p-3.5 space-y-2.5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              {row?.speciesId > 0 && (
                                <img src={getSpriteUrl(row.speciesId)} alt={bm.species} className="h-10 w-10 object-contain" />
                              )}
                              <div>
                                <div className="flex items-center gap-2">
                                  <span className="font-semibold text-sm text-slate-100">{bm.species}</span>
                                  <span className="text-xs text-slate-400 tabular-nums">Lv.{bm.level}</span>
                                  {row?.types.map((t) => (
                                    <span key={t} className={`rounded border px-1.5 py-0 text-[10px] ${TYPE_COLORS[t] ?? ''}`}>
                                      {t}
                                    </span>
                                  ))}
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  {bm.ability}{bm.item ? ` @ ${bm.item}` : ''} • {bm.moves.join(', ')}
                                </div>
                              </div>
                            </div>
                            <span className="text-[11px] font-mono tabular-nums text-slate-400">Est. Spe ~{row?.estimatedSpeed ?? '—'}</span>
                          </div>

                          {row && (
                            <div className="grid gap-2 sm:grid-cols-3 text-[11px]">
                              <div className="rounded-lg bg-[#111622] px-2.5 py-2">
                                <div className="flex items-center gap-1 font-semibold text-emerald-400 mb-1">
                                  <Swords className="h-3 w-3" /> SE Answers
                                </div>
                                <div className="text-slate-300">
                                  {row.offensiveAnswers.length > 0 ? row.offensiveAnswers.map((a) => a.displayName).join(', ') : 'None'}
                                </div>
                              </div>
                              <div className="rounded-lg bg-[#111622] px-2.5 py-2">
                                <div className="flex items-center gap-1 font-semibold text-sky-400 mb-1">
                                  <ShieldCheck className="h-3 w-3" /> Safe Checks
                                </div>
                                <div className="text-slate-300">
                                  {row.defensiveChecks.length > 0 ? row.defensiveChecks.map((c) => c.displayName).join(', ') : 'None'}
                                </div>
                              </div>
                              <div className="rounded-lg bg-[#111622] px-2.5 py-2">
                                <div className="flex items-center gap-1 font-semibold text-amber-400 mb-1">
                                  <Zap className="h-3 w-3" /> Outspeeds
                                </div>
                                <div className="text-slate-300">
                                  {row.outspeedsBy.length > 0 ? row.outspeedsBy.join(', ') : 'None'}
                                </div>
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                  )}
                </>
              ) : (
                <p className="text-sm text-slate-400">Select a boss encounter on the left to inspect team matchups.</p>
              )}
              {selectedBoss && (
                <div className="grid gap-4 border-t border-line pt-4 md:grid-cols-2">
                  <BossPrepNotes boss={selectedBoss} run={run} onSave={onSaveBossNotes} />
                  <DamageCalculator
                    key={selectedBoss.id}
                    runId={run.id}
                    boss={selectedBoss}
                    living={living}
                    preferredPlayerId={sandboxIds[0]}
                    hideBossMoves={hideBossMoves}
                  />
                </div>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Type Coverage Matrix */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">
          Team Type Coverage Matrix
        </h2>
        {coverage && (
          <TeamCoverage coverage={coverage} team={sandboxTeam} game={game} />
        )}
      </section>

      {/* Showdown Export */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-400">Pokémon Showdown Export</h2>
          <div className="flex items-center gap-2">
            <select
              value={scope}
              onChange={(e) => setScope(e.target.value as 'party' | 'box' | 'all')}
              className="rounded-md border border-[#232c40] bg-[#111622] px-2.5 py-1 text-xs text-slate-200"
            >
              <option value="party">Party</option>
              <option value="box">PC Box</option>
              <option value="all">All Living</option>
            </select>
            <button
              type="button"
              onClick={() => void copyShowdown()}
              className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1 text-xs font-medium text-white hover:bg-emerald-500 cursor-pointer"
            >
              {copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied!' : 'Copy'}
            </button>
          </div>
        </div>
        <textarea
          readOnly
          rows={7}
          value={showdownText || 'No Pokémon in selected scope.'}
          className="w-full rounded-xl border border-[#232c40] bg-[#0b0e14] p-3 font-mono text-xs text-slate-300"
        />
      </section>
    </div>
  );
}
