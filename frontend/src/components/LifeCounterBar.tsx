import { ChevronLeft, ChevronRight, Minus, Plus } from 'lucide-react';
import type { Run, TrackedPokemon } from '../types';
import { getSpriteUrl } from '../utils/sprites';

interface LifeCounterBarProps {
  run: Run;
  onSetMaxLives: (maxLives: number | null) => Promise<void>;
  onSetDeadOrder: (order: string[]) => Promise<void>;
}

export function getOrderedDeadPokemon(run: Run): TrackedPokemon[] {
  const dead = run.pokemon.filter((p) => p.status === 'Dead');
  const orderMap = new Map((run.deadOrder ?? []).map((id, idx) => [id, idx]));
  return [...dead].sort((a, b) => {
    const ia = orderMap.get(a.id);
    const ib = orderMap.get(b.id);
    if (ia !== undefined && ib !== undefined) return ia - ib;
    if (ia !== undefined) return -1;
    if (ib !== undefined) return 1;
    return (a.diedAt ?? '').localeCompare(b.diedAt ?? '');
  });
}

export function LifeCounterBar({ run, onSetMaxLives, onSetDeadOrder }: LifeCounterBarProps) {
  const maxLives = run.ruleset.maxLives ?? null;
  const orderedDead = getOrderedDeadPokemon(run);

  if (maxLives === null) {
    return (
      <div className="flex items-center justify-between rounded-xl border border-[#232c40] bg-[#111622] px-4 py-2.5 text-xs">
        <span className="text-slate-400">Life Counter is disabled ({orderedDead.length} deaths logged).</span>
        <button
          type="button"
          onClick={() => void onSetMaxLives(10)}
          className="rounded-md bg-[#161c2c] border border-[#232c40] px-2.5 py-1 text-slate-200 hover:bg-slate-800 cursor-pointer"
        >
          Enable Life Counter (10)
        </button>
      </div>
    );
  }

  const remaining = Math.max(0, maxLives - orderedDead.length);
  const overflow = Math.max(0, orderedDead.length - maxLives);

  const moveDead = (idx: number, dir: -1 | 1) => {
    const target = idx + dir;
    if (target < 0 || target >= orderedDead.length) return;
    const next = orderedDead.map((p) => p.id);
    [next[idx], next[target]] = [next[target], next[idx]];
    void onSetDeadOrder(next);
  };

  const applySort = (mode: 'chrono' | 'level') => {
    const sorted = [...orderedDead].sort((a, b) =>
      mode === 'level' ? b.level - a.level : (a.diedAt ?? '').localeCompare(b.diedAt ?? '')
    );
    void onSetDeadOrder(sorted.map((p) => p.id));
  };

  return (
    <section className="rounded-xl border border-[#232c40] bg-[#111622] p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 className="text-sm font-semibold text-slate-100">Life Counter</h2>
          <span
            className={`rounded-md px-2 py-0.5 text-xs font-semibold tabular-nums ${
              remaining === 0
                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                : remaining <= 2
                ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
                : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
            }`}
          >
            {remaining} / {maxLives} Lives Left
          </span>
          {overflow > 0 && (
            <span className="text-xs text-rose-400 tabular-nums">+{overflow} over limit</span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs">
          {orderedDead.length > 1 && (
            <div className="flex items-center gap-1 mr-2">
              <span className="text-slate-500">Order:</span>
              <button
                type="button"
                onClick={() => applySort('chrono')}
                className="rounded border border-[#232c40] bg-[#161c2c] px-2 py-0.5 text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                Chronological
              </button>
              <button
                type="button"
                onClick={() => applySort('level')}
                className="rounded border border-[#232c40] bg-[#161c2c] px-2 py-0.5 text-slate-300 hover:bg-slate-800 cursor-pointer"
              >
                By Level
              </button>
            </div>
          )}

          <div className="flex items-center gap-1 rounded-lg border border-[#232c40] bg-[#0b0e14] px-1.5 py-0.5">
            <button
              type="button"
              aria-label="Decrease max lives"
              onClick={() => void onSetMaxLives(Math.max(1, maxLives - 1))}
              className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
            >
              <Minus className="h-3 w-3" />
            </button>
            <input
              type="number"
              aria-label="Max Lives"
              min={1}
              max={50}
              value={maxLives}
              onChange={(e) => {
                const v = Number(e.target.value);
                if (v >= 1 && v <= 50) void onSetMaxLives(v);
              }}
              className="w-10 bg-transparent text-center text-xs font-semibold tabular-nums text-slate-100 focus:outline-none"
            />
            <button
              type="button"
              aria-label="Increase max lives"
              onClick={() => void onSetMaxLives(Math.min(50, maxLives + 1))}
              className="p-1 text-slate-400 hover:text-slate-100 cursor-pointer"
            >
              <Plus className="h-3 w-3" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => void onSetMaxLives(null)}
            className="text-slate-500 hover:text-slate-300 cursor-pointer"
          >
            Disable
          </button>
        </div>
      </div>

      {/* Hearts Grid */}
      <div className="flex flex-wrap gap-2.5">
        {Array.from({ length: maxLives }).map((_, idx) => {
          const deadMon = orderedDead[idx];
          if (!deadMon) {
            return (
              <div
                key={`life-${idx}`}
                title={`Life #${idx + 1} (Intact)`}
                className="flex h-14 w-12 flex-col items-center justify-center rounded-lg border border-[#232c40] bg-[#0b0e14]"
              >
                <HeartSvg crossed={false} />
              </div>
            );
          }

          return (
            <div
              key={deadMon.id}
              title={`${deadMon.nickname || deadMon.speciesName} (${deadMon.speciesName} Lv.${deadMon.level}) — ${deadMon.deathCause || 'Fainted'}`}
              className="group relative flex w-16 flex-col items-center rounded-lg border border-rose-500/30 bg-[#0b0e14] p-1.5"
            >
              <div className="relative flex h-10 w-10 items-center justify-center">
                <HeartSvg crossed />
                <img
                  src={getSpriteUrl(deadMon.speciesId, deadMon.isShiny)}
                  alt={deadMon.speciesName}
                  className="relative z-10 h-9 w-9 object-contain grayscale contrast-125 drop-shadow"
                />
              </div>
              <span className="w-full truncate text-center text-[10px] font-medium text-slate-300">
                {deadMon.nickname || deadMon.speciesName}
              </span>

              {orderedDead.length > 1 && (
                <div className="mt-0.5 flex items-center gap-1 opacity-0 group-hover:opacity-100 focus-within:opacity-100 transition">
                  <button
                    type="button"
                    aria-label={`Move ${deadMon.speciesName} left`}
                    disabled={idx === 0}
                    onClick={() => moveDead(idx, -1)}
                    className="rounded bg-[#161c2c] p-0.5 text-slate-300 disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronLeft className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    aria-label={`Move ${deadMon.speciesName} right`}
                    disabled={idx === orderedDead.length - 1}
                    onClick={() => moveDead(idx, 1)}
                    className="rounded bg-[#161c2c] p-0.5 text-slate-300 disabled:opacity-30 cursor-pointer"
                  >
                    <ChevronRight className="h-3 w-3" />
                  </button>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </section>
  );
}

function HeartSvg({ crossed }: { crossed: boolean }) {
  return (
    <svg
      viewBox="0 0 24 24"
      className={crossed ? 'absolute inset-0 h-full w-full opacity-55' : 'h-6 w-6'}
      aria-hidden="true"
    >
      <path
        d="M12 21.35l-1.45-1.32C5.4 15.36 2 12.28 2 8.5 2 5.42 4.42 3 7.5 3c1.74 0 3.41.81 4.5 2.09C13.09 3.81 14.76 3 16.5 3 19.58 3 22 5.42 22 8.5c0 3.78-3.4 6.86-8.55 11.54L12 21.35z"
        fill={crossed ? '#4c0519' : '#e11d48'}
        stroke={crossed ? '#f43f5e' : '#fb7185'}
        strokeWidth="1.2"
      />
      {crossed && (
        <path d="M4 4L20 20" stroke="#f43f5e" strokeWidth="2.2" strokeLinecap="round" />
      )}
    </svg>
  );
}
