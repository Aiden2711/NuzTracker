import { useEffect, useState } from 'react';
import { Calculator } from 'lucide-react';
import { api } from '../api';
import type { BossFight, DamageCalcRequest, DamageCalcResult, DamageMoveOption, TrackedPokemon } from '../types';

const fieldClass = 'min-w-0 rounded border border-line bg-panel px-2 py-1.5 text-xs text-ink';

interface DamageCalculatorProps {
  runId: string;
  boss: BossFight;
  living: TrackedPokemon[];
  preferredPlayerId?: string;
  hideBossMoves: boolean;
}

export function DamageCalculator({ runId, boss, living, preferredPlayerId, hideBossMoves }: DamageCalculatorProps) {
  const [playerId, setPlayerId] = useState('');
  const [bossIndex, setBossIndex] = useState(0);
  const [playerAttacking, setPlayerAttacking] = useState(true);
  const player = living.find((mon) => mon.id === playerId)
    ?? living.find((mon) => mon.id === preferredPlayerId)
    ?? living[0];

  return (
    <div className="min-w-0 rounded-lg border border-line bg-canvas p-3 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <h4 className="flex items-center gap-1.5 text-xs font-semibold text-ink">
          <Calculator className="h-4 w-4 text-emerald-400" /> Damage Calculator
        </h4>
        <button type="button" onClick={() => setPlayerAttacking((value) => !value)} className={`${fieldClass} text-sky-300 cursor-pointer`}>
          {playerAttacking ? 'You → Boss' : 'Boss → You'}
        </button>
      </div>
      {player && boss.team.length > 0 ? (
        <>
          <div className="grid grid-cols-2 gap-2">
            <select aria-label="Your Pokémon" value={player.id} onChange={(e) => setPlayerId(e.target.value)} className={fieldClass}>
              {living.map((mon) => <option key={mon.id} value={mon.id}>{mon.nickname || mon.speciesName} (Lv.{mon.level})</option>)}
            </select>
            <select aria-label="Boss Pokémon" value={bossIndex} onChange={(e) => setBossIndex(Number(e.target.value))} className={fieldClass}>
              {boss.team.map((mon, index) => <option key={index} value={index}>{mon.species} (Lv.{mon.level})</option>)}
            </select>
          </div>
          <DamageMoveForm
            key={JSON.stringify([player.id, player.speciesId, player.form, player.fusionBodySpeciesId, player.moves, bossIndex, playerAttacking, hideBossMoves])}
            runId={runId}
            playerId={player.id}
            bossId={boss.id}
            bossIndex={bossIndex}
            playerAttacking={playerAttacking}
            manualOnly={!playerAttacking && hideBossMoves}
          />
        </>
      ) : <p className="text-xs text-ink-muted">Add a living Pokémon and select a boss with a team to calculate damage.</p>}
    </div>
  );
}

function DamageMoveForm({ runId, playerId, bossId, bossIndex, playerAttacking, manualOnly }: {
  runId: string;
  playerId: string;
  bossId: string;
  bossIndex: number;
  playerAttacking: boolean;
  manualOnly: boolean;
}) {
  const [moves, setMoves] = useState<DamageMoveOption[]>();
  const [loadError, setLoadError] = useState(false);
  const [query, setQuery] = useState('');
  const [choice, setChoice] = useState(manualOnly ? 'custom' : '');
  const [customName, setCustomName] = useState('');
  const [power, setPower] = useState('');
  const [category, setCategory] = useState<DamageCalcRequest['category']>('Physical');
  const [crit, setCrit] = useState(false);
  const [calculation, setCalculation] = useState<{ key: string; result?: DamageCalcResult }>();
  const [pending, setPending] = useState(false);

  useEffect(() => {
    if (manualOnly) return;
    let active = true;
    void api.getDamageMoves(runId, playerId, playerAttacking ? undefined : { id: bossId, index: bossIndex })
      .then((data) => { if (active) setMoves(data); })
      .catch(() => { if (active) setLoadError(true); });
    return () => { active = false; };
  }, [runId, playerId, playerAttacking, bossId, bossIndex, manualOnly]);

  const selected = moves?.find((move) => move.name === choice);
  const visibleMoves = moves?.filter((move) => move === selected || move.name.toLowerCase().includes(query.trim().toLowerCase())) ?? [];
  const moveName = choice === 'custom' ? customName.trim() : selected?.name ?? '';
  const powerNumber = Number(power);
  const canCalculate = !!moveName && selected?.category !== 'status' && Number.isInteger(powerNumber) && powerNumber > 0 && powerNumber <= 250;
  const request: DamageCalcRequest = {
    pokemonId: playerId, bossId, bossMonIndex: bossIndex, playerAttacking,
    moveName, basePower: powerNumber, category, isCrit: crit, moveType: selected?.type,
  };
  const key = JSON.stringify(request);
  const current = calculation?.key === key ? calculation : undefined;

  const chooseMove = (name: string) => {
    const move = moves?.find((option) => option.name === name);
    setChoice(name);
    setPower(move?.power ? String(move.power) : name === 'custom' ? '80' : '');
    setCategory(move?.category === 'special' ? 'Special' : 'Physical');
    setCalculation(undefined);
  };

  const calculate = async () => {
    setPending(true);
    try {
      setCalculation({ key, result: await api.calcDamage(runId, request) });
    } catch {
      setCalculation({ key });
    } finally {
      setPending(false);
    }
  };

  return (
    <form className="space-y-2" onSubmit={(e) => { e.preventDefault(); if (canCalculate && !pending) void calculate(); }}>
      {!manualOnly && (
        <div className="grid gap-2">
          <input type="search" aria-label="Search moves" placeholder={playerAttacking ? 'Search learnable moves' : 'Search boss moves'} value={query} onChange={(e) => setQuery(e.target.value)} className={fieldClass} />
          <select aria-label="Move" value={choice} onChange={(e) => chooseMove(e.target.value)} className={fieldClass}>
            <option value="">{loadError ? 'Move list unavailable' : !moves ? 'Loading moves…' : visibleMoves.length ? 'Select a move' : 'No matching moves'}</option>
            {visibleMoves.map((move) => (
              <option key={move.name} value={move.name}>
                {move.name}{move.category === 'status' ? ' · Status' : move.power ? ` · ${move.power} power` : ''}
              </option>
            ))}
            <option value="custom">Enter a custom move</option>
          </select>
        </div>
      )}
      {choice === 'custom' && (
        <input aria-label="Custom move name" placeholder="Move name" value={customName} onChange={(e) => setCustomName(e.target.value)} className={`w-full ${fieldClass}`} />
      )}
      <div className="flex flex-wrap items-end gap-2">
        <label className="grid gap-1 text-[11px] text-ink-muted">
          Base power
          <input type="number" min={1} max={250} value={power} onChange={(e) => setPower(e.target.value)} className={`w-20 ${fieldClass}`} />
        </label>
        <label className="grid gap-1 text-[11px] text-ink-muted">
          Category
          <select value={category} onChange={(e) => setCategory(e.target.value as DamageCalcRequest['category'])} className={fieldClass}>
            <option value="Physical">Physical</option>
            <option value="Special">Special</option>
          </select>
        </label>
        <label className="inline-flex items-center gap-1 self-end pb-1.5 text-[11px] text-ink-muted">
          <input type="checkbox" checked={crit} onChange={(e) => setCrit(e.target.checked)} /> Crit
        </label>
        <button type="submit" disabled={!canCalculate || pending} className="rounded bg-emerald-600 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50">
          Calculate
        </button>
      </div>
      {selected?.category === 'status' && <p className="text-xs text-ink-muted">Status moves do not deal direct damage.</p>}
      {selected && selected.category !== 'status' && !selected.power && <p className="text-xs text-ink-muted">Enter base power for this move.</p>}
      <div aria-live="polite">
        {current?.result ? (
          <div className="rounded border border-line bg-panel px-2.5 py-2 text-xs tabular-nums">
            <div className="flex flex-wrap justify-between gap-1 font-semibold">
              <span className="text-emerald-300">{current.result.koText}</span>
              <span className="text-ink">{current.result.minDamage}–{current.result.maxDamage} / {current.result.defenderMaxHp} HP ({current.result.minPercent}%–{current.result.maxPercent}%)</span>
            </div>
            <div className="mt-0.5 text-ink-muted">{current.result.resolvedMoveType} ({current.result.typeEffectiveness}×){current.result.isStab && ' · STAB'}</div>
          </div>
        ) : current && <p className="text-xs text-rose-400">Could not calculate damage. Try again.</p>}
      </div>
    </form>
  );
}
