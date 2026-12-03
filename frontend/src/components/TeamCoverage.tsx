import { useId, useState } from 'react';
import { typeChipStyle } from '../lib/i18n';
import type { LsGamePackSummary, TrackedPokemon, TypeCoverageResult } from '../types';
import { PokemonSprite } from './PokemonSprite';

const affinity = [
  { label: 'Weak', color: 'bg-rose-400', textColor: 'text-rose-300', matches: (value: number) => value > 1 },
  { label: 'Resists', color: 'bg-emerald-400', textColor: 'text-emerald-300', matches: (value: number) => value > 0 && value < 1 },
  { label: 'Immune', color: 'bg-sky-400', textColor: 'text-sky-300', matches: (value: number) => value === 0 },
  { label: 'Neutral', color: 'bg-slate-500', textColor: 'text-ink-muted', matches: (value: number) => value === 1 },
];

export function TeamCoverage({ coverage, team, game }: {
  coverage: TypeCoverageResult;
  team: TrackedPokemon[];
  game?: LsGamePackSummary;
}) {
  const id = useId();
  const [hovered, setHovered] = useState<string>();
  const [focused, setFocused] = useState<string>();
  const [pinned, setPinned] = useState<string>();
  const active = hovered ?? focused ?? pinned;

  if (!team.length) return <p className="text-sm text-ink-muted">Select Pokémon in the sandbox to see team coverage.</p>;

  return (
    <div className="grid gap-2.5 [grid-template-columns:repeat(auto-fit,minmax(min(100%,160px),1fr))]">
      {coverage.defensive.map((row) => {
        const members = row.members.flatMap(({ pokemonId, multiplier }) => {
          const mon = team.find((candidate) => candidate.id === pokemonId);
          return mon ? [{ mon, multiplier }] : [];
        });
        const groups = affinity.map((group) => ({
          ...group,
          members: members.filter((member) => group.matches(member.multiplier)),
        }));
        const stab = coverage.offensive.find((type) => type.type === row.type)?.superEffectiveCount ?? 0;
        const detailsId = `${id}-${row.type}`;
        const open = active === row.type;
        return (
          <div
            key={row.type}
            className={`relative min-w-0 ${open ? 'z-20' : ''}`}
            onMouseEnter={() => setHovered(row.type)}
            onMouseLeave={() => setHovered(undefined)}
          >
            <button
              type="button"
              aria-expanded={open}
              aria-controls={open ? detailsId : undefined}
              onFocus={() => setFocused(row.type)}
              onBlur={() => setFocused(undefined)}
              onClick={() => {
                if (pinned === row.type) {
                  setHovered(undefined);
                  setFocused(undefined);
                  setPinned(undefined);
                } else setPinned(row.type);
              }}
              onKeyDown={(e) => {
                if (e.key === 'Escape') {
                  setPinned(undefined);
                  setFocused(undefined);
                  setHovered(undefined);
                }
              }}
              className={`w-full rounded-xl border bg-panel p-3 text-left outline-none transition focus-visible:ring-2 focus-visible:ring-sky-400 ${open ? 'border-sky-400/70' : 'border-line'}`}
            >
              <span className="flex items-center justify-between gap-2">
                <span style={typeChipStyle(row.type)} className="rounded px-2 py-0.5 text-[11px] font-bold">{row.type}</span>
                <span
                  className={`text-[11px] font-semibold tabular-nums ${row.netScore < 0 ? 'text-rose-300' : row.netScore > 0 ? 'text-emerald-300' : 'text-ink-muted'}`}
                  title="Defensive score. Immunity, quarter resistance and quadruple weakness count double."
                >
                  {row.netScore > 0 ? '+' : ''}{row.netScore}
                </span>
              </span>
              <span className="my-2 flex gap-1" aria-hidden="true">
                {groups.flatMap((group) => group.members.map(({ mon }) => (
                  <span key={mon.id} className={`h-1.5 flex-1 rounded-full ${group.color}`} />
                )))}
              </span>
              <span className="grid grid-cols-2 gap-x-1 gap-y-0.5 text-[10px] tabular-nums">
                {groups.map((group) => <span key={group.label} className={group.textColor}>{group.label} {group.members.length}</span>)}
              </span>
              <span className="mt-1 block text-[10px] tabular-nums text-ink-muted" title="Team members with a super-effective same-type attack by typing">SE STAB {stab}</span>
            </button>
            {open && (
              <div id={detailsId} className="absolute inset-x-0 top-full pt-1.5">
                <div className="space-y-2 rounded-xl border border-line bg-panel p-2.5 shadow-xl shadow-black/30">
                  {groups.filter((group) => group.members.length).map((group) => (
                    <div key={group.label}>
                      <p className={`text-[11px] font-semibold ${group.textColor}`}>{group.label}</p>
                      <ul className="mt-0.5 space-y-0.5">
                        {group.members.map(({ mon, multiplier }) => (
                          <li key={mon.id} className="flex items-center gap-1 rounded bg-sunken px-1 text-[11px] text-ink">
                            <PokemonSprite speciesId={mon.speciesId} bodySpeciesId={mon.fusionBodySpeciesId} isShiny={mon.isShiny} packId={game?.id} spriteSet={game?.spriteSet} alt="" className="h-7 w-7 shrink-0 object-contain" />
                            <span className="min-w-0 flex-1 break-words">{mon.nickname || mon.speciesName}</span>
                            <span className={`tabular-nums ${group.textColor}`}>{multiplier}×</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
