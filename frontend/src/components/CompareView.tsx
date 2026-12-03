import { useEffect, useState } from 'react';
import { GitCompareArrows, Plus, Users, X } from 'lucide-react';
import { api } from '../api';
import type { Run, SpeciesDetail, SpeciesSummary } from '../types';
import { getSpriteUrl, TYPE_COLORS } from '../utils/sprites';

interface CompareViewProps {
  run: Run;
}

const STAT_KEYS: { label: string; key: keyof SpeciesDetail['baseStats'] }[] = [
  { label: 'HP', key: 'hp' },
  { label: 'Atk', key: 'atk' },
  { label: 'Def', key: 'def' },
  { label: 'SpA', key: 'spA' },
  { label: 'SpD', key: 'spD' },
  { label: 'Spe', key: 'spe' },
  { label: 'BST', key: 'bst' },
];

export function CompareView({ run }: CompareViewProps) {
  const [speciesList, setSpeciesList] = useState<SpeciesSummary[]>([]);
  const [slots, setSlots] = useState<number[]>(() => [
    run.pokemon[0]?.speciesId ?? 258,
    run.pokemon[1]?.speciesId ?? 6,
  ]);
  const [filters, setFilters] = useState<Record<number, string>>({});
  const [details, setDetails] = useState<Record<number, SpeciesDetail>>({});

  useEffect(() => {
    void api.listSpecies(run.gameVersion).then(setSpeciesList).catch(() => setSpeciesList([]));
  }, [run.gameVersion]);

  useEffect(() => {
    for (const id of slots) {
      if (id && !details[id]) {
        void api.getSpeciesDetail(id, run.gameVersion).then((d) => {
          setDetails((prev) => ({ ...prev, [id]: d }));
        }).catch(() => { /* ignore */ });
      }
    }
  }, [slots, run.gameVersion, details]);

  const living = run.pokemon.filter((p) => p.status === 'Party' || p.status === 'Boxed');
  const party = run.pokemon.filter((p) => p.status === 'Party');
  const activeDetails = slots.map((id) => details[id]).filter((d): d is SpeciesDetail => Boolean(d));
  const types = activeDetails[0] ? Object.keys(activeDetails[0].defensiveMatchups) : [];

  const addSlot = () => {
    if (slots.length >= 6) return;
    const nextId = speciesList.find((s) => !slots.includes(s.speciesId))?.speciesId ?? 1;
    setSlots((prev) => [...prev, nextId]);
  };

  const removeSlot = (index: number) => {
    if (slots.length <= 2) return;
    setSlots((prev) => prev.filter((_, i) => i !== index));
  };

  const loadParty = () => {
    if (party.length < 2) return;
    setSlots(party.slice(0, 6).map((p) => p.speciesId));
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-3">
          <h2 className="flex items-center gap-2 text-base font-semibold text-slate-100">
            <GitCompareArrows className="h-4 w-4 text-emerald-400" />
            Compare Pokémon ({slots.length}/6)
          </h2>
          <span className="text-xs text-slate-400">
            Dataset: <strong className="text-slate-200">{run.gameVersion}</strong> (Gen {run.generation})
          </span>
        </div>

        <div className="flex items-center gap-2">
          {party.length >= 2 && (
            <button
              type="button"
              onClick={loadParty}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#232c40] bg-[#161c2c] px-3 py-1.5 text-xs font-medium text-slate-200 hover:bg-slate-800 cursor-pointer"
            >
              <Users className="h-3.5 w-3.5 text-sky-400" />
              Load Party
            </button>
          )}
          <button
            type="button"
            disabled={slots.length >= 6}
            onClick={addSlot}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-40 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            Add Pokémon
          </button>
        </div>
      </div>

      {/* Dynamic Slot Pickers */}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {slots.map((id, idx) => (
          <SpeciesPicker
            key={idx}
            label={`Pokémon ${idx + 1}`}
            canRemove={slots.length > 2}
            onRemove={() => removeSlot(idx)}
            speciesList={speciesList}
            living={living}
            selectedId={id}
            filter={filters[idx] ?? ''}
            onFilter={(v) => setFilters((prev) => ({ ...prev, [idx]: v }))}
            onSelect={(nextId) => setSlots((prev) => prev.map((s, i) => (i === idx ? nextId : s)))}
            detail={details[id] ?? null}
          />
        ))}
      </div>

      {/* Stat Comparison Table */}
      {activeDetails.length >= 2 && (
        <div className="grid gap-6 xl:grid-cols-12">
          <div className="xl:col-span-6 overflow-x-auto rounded-xl border border-[#232c40] bg-[#111622] p-5 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Base Stats Comparison</h3>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#232c40] text-slate-400">
                  <th className="py-2 pr-3 text-left font-medium">Stat</th>
                  {slots.map((id, idx) => {
                    const d = details[id];
                    return (
                      <th key={idx} className="px-2 py-2 text-right font-medium text-slate-200">
                        {d?.name ?? `#${id}`}
                      </th>
                    );
                  })}
                  {slots.length === 2 && (
                    <th className="pl-3 py-2 text-right font-medium text-slate-400">Delta</th>
                  )}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232c40]/60 tabular-nums">
                {STAT_KEYS.map(({ label, key }) => {
                  const vals = slots.map((id) => details[id]?.baseStats[key] ?? 0);
                  const max = Math.max(...vals);
                  const min = Math.min(...vals);
                  const delta = slots.length === 2 ? vals[0] - vals[1] : null;
                  return (
                    <tr key={key}>
                      <td className="py-2 pr-3 font-mono text-slate-400">{label}</td>
                      {vals.map((v, i) => (
                        <td
                          key={i}
                          className={`px-2 py-2 text-right font-mono ${
                            v === max && max !== min ? 'font-semibold text-emerald-400' : 'text-slate-200'
                          }`}
                        >
                          {v}
                        </td>
                      ))}
                      {delta !== null && (
                        <td
                          className={`pl-3 py-2 text-right font-mono ${
                            delta > 0 ? 'text-emerald-400' : delta < 0 ? 'text-rose-400' : 'text-slate-500'
                          }`}
                        >
                          {delta > 0 ? `+${delta}` : delta}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          <div className="xl:col-span-6 overflow-x-auto rounded-xl border border-[#232c40] bg-[#111622] p-5 space-y-3">
            <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Defensive Effectiveness</h3>
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-[#232c40] text-slate-400">
                  <th className="py-1.5 pr-3 text-left font-medium">Attack Type</th>
                  {slots.map((id, idx) => {
                    const d = details[id];
                    return (
                      <th key={idx} className="px-2 py-1.5 text-center font-medium text-slate-200">
                        {d?.name ?? `#${id}`}
                      </th>
                    );
                  })}
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232c40]/60 tabular-nums font-mono">
                {types.map((t) => (
                  <tr key={t} className="hover:bg-[#161c2c]/40">
                    <td className="py-1.5 pr-3 font-sans text-slate-300">{t}</td>
                    {slots.map((id, idx) => (
                      <td key={idx} className="px-2 py-1.5 text-center">
                        <MultBadge val={details[id]?.defensiveMatchups[t] ?? 1} />
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}
    </div>
  );
}

function MultBadge({ val }: { val: number }) {
  const label = val === 0 ? '0×' : val === 0.25 ? '¼×' : val === 0.5 ? '½×' : `${val}×`;
  const cls =
    val === 0
      ? 'text-sky-300'
      : val < 1
      ? 'text-emerald-400'
      : val >= 2
      ? 'text-rose-400 font-semibold'
      : 'text-slate-500';
  return <span className={cls}>{label}</span>;
}

function SpeciesPicker({
  label,
  canRemove,
  onRemove,
  speciesList,
  living,
  selectedId,
  filter,
  onFilter,
  onSelect,
  detail,
}: {
  label: string;
  canRemove: boolean;
  onRemove: () => void;
  speciesList: SpeciesSummary[];
  living: Run['pokemon'];
  selectedId: number;
  filter: string;
  onFilter: (v: string) => void;
  onSelect: (id: number) => void;
  detail: SpeciesDetail | null;
}) {
  const filtered = speciesList.filter(
    (s) => !filter.trim() || s.name.toLowerCase().includes(filter.toLowerCase()) || String(s.speciesId).includes(filter)
  );

  return (
    <div className="rounded-xl border border-[#232c40] bg-[#111622] p-4 space-y-3">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs font-semibold uppercase tracking-wider text-slate-400">{label}</span>
        <div className="flex items-center gap-1.5">
          {living.length > 0 && (
            <select
              aria-label={`${label} from run`}
              value=""
              onChange={(e) => {
                if (e.target.value) onSelect(Number(e.target.value));
              }}
              className="rounded-md border border-[#232c40] bg-[#161c2c] px-2 py-1 text-xs text-slate-200"
            >
              <option value="">From Run…</option>
              {living.map((m) => (
                <option key={m.id} value={m.speciesId}>
                  {m.nickname || m.speciesName} ({m.speciesName})
                </option>
              ))}
            </select>
          )}
          {canRemove && (
            <button
              type="button"
              aria-label={`Remove ${label}`}
              onClick={onRemove}
              className="rounded p-1 text-slate-400 hover:bg-slate-800 hover:text-rose-300 cursor-pointer"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          )}
        </div>
      </div>

      <div className="flex gap-2">
        <input
          type="text"
          placeholder="Filter..."
          value={filter}
          onChange={(e) => onFilter(e.target.value)}
          className="w-24 rounded-lg border border-[#232c40] bg-[#0b0e14] px-2 py-1.5 text-xs text-slate-100"
        />
        <select
          aria-label={label}
          value={selectedId}
          onChange={(e) => onSelect(Number(e.target.value))}
          className="flex-1 min-w-0 rounded-lg border border-[#232c40] bg-[#161c2c] px-2 py-1.5 text-xs text-slate-100"
        >
          {filtered.slice(0, 200).map((s) => (
            <option key={s.speciesId} value={s.speciesId}>
              #{s.speciesId} {s.name} (BST {s.baseStats.bst})
            </option>
          ))}
        </select>
      </div>

      {detail && (
        <div className="flex items-center gap-3 pt-1">
          <img src={getSpriteUrl(detail.speciesId)} alt={detail.name} className="h-12 w-12 rounded-lg bg-[#0b0e14] p-1 object-contain" />
          <div className="min-w-0">
            <div className="font-semibold text-sm text-slate-100 truncate">{detail.name}</div>
            <div className="mt-1 flex flex-wrap gap-1">
              {detail.types.map((t) => (
                <span key={t} className={`rounded border px-1.5 py-0.5 text-[10px] font-medium ${TYPE_COLORS[t] ?? ''}`}>
                  {t}
                </span>
              ))}
            </div>
            <div className="mt-1 text-[11px] text-slate-400 truncate">{detail.abilities.join(', ')}</div>
          </div>
        </div>
      )}
    </div>
  );
}
