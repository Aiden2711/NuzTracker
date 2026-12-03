import { useEffect, useState } from 'react';
import { ArrowRight, BookOpen, Search } from 'lucide-react';
import { api } from '../api';
import type { EvolutionStageNode, NatureInfo, SpeciesDetail, SpeciesSummary } from '../types';
import { getSpriteUrl, TYPE_COLORS } from '../utils/sprites';

export const MOVESET_VERSIONS = [
  { label: 'Native (Game Default)', value: '' },
  { label: 'Gen 3 — Emerald (E)', value: 'E' },
  { label: 'Gen 4 — Platinum (Pt)', value: 'Pt' },
  { label: 'Gen 5 — Black 2 (B2)', value: 'B2' },
  { label: 'Gen 6 — X (X)', value: 'X' },
  { label: 'Gen 7 — Ultra Sun (US)', value: 'US' },
  { label: 'Gen 8 — Sword (SW)', value: 'SW' },
  { label: 'Gen 9 — Scarlet (SL)', value: 'SL' },
];

export function EvolutionChainStrip({
  chain,
  currentSpeciesId,
  onSelectSpecies,
}: {
  chain: EvolutionStageNode[];
  currentSpeciesId: number;
  onSelectSpecies?: (speciesId: number) => void;
}) {
  if (chain.length <= 1) {
    return <p className="text-xs text-slate-500">Does not evolve.</p>;
  }

  return (
    <div className="flex flex-wrap items-center gap-2">
      {chain.map((node, idx) => {
        const isCurrent = node.speciesId === currentSpeciesId;
        return (
          <div key={`${node.speciesId}-${idx}`} className="flex items-center gap-2">
            {idx > 0 && <ArrowRight className="h-3.5 w-3.5 text-slate-500 shrink-0" />}
            <button
              type="button"
              onClick={() => onSelectSpecies?.(node.speciesId)}
              className={`flex items-center gap-2 rounded-lg border px-2.5 py-1.5 text-xs transition ${
                onSelectSpecies ? 'cursor-pointer hover:border-emerald-500/50' : 'cursor-default'
              } ${
                isCurrent
                  ? 'border-emerald-500/60 bg-emerald-500/15 text-emerald-200'
                  : 'border-[#232c40] bg-[#161c2c] text-slate-200'
              }`}
            >
              <img src={getSpriteUrl(node.speciesId)} alt={node.speciesName} className="h-7 w-7 object-contain" />
              <div className="text-left">
                <div className="font-medium leading-tight">{node.speciesName}</div>
                <div className="text-[10px] text-slate-400">{node.condition}</div>
              </div>
            </button>
          </div>
        );
      })}
    </div>
  );
}

interface PokedexViewProps {
  gameVersion?: string;
  defaultLevelUpOverride?: string | null;
  defaultTmOverride?: string | null;
}

export function PokedexView({ gameVersion, defaultLevelUpOverride, defaultTmOverride }: PokedexViewProps) {
  const [subTab, setSubTab] = useState<'pokemon' | 'natures'>('pokemon');
  const [query, setQuery] = useState('');
  const [speciesList, setSpeciesList] = useState<SpeciesSummary[]>([]);
  const [selectedId, setSelectedId] = useState<number>(1);
  const [levelUpOverride, setLevelUpOverride] = useState<string>(defaultLevelUpOverride ?? '');
  const [tmOverride, setTmOverride] = useState<string>(defaultTmOverride ?? '');
  const [detail, setDetail] = useState<SpeciesDetail | null>(null);
  const [tmFilter, setTmFilter] = useState('');
  const [natures, setNatures] = useState<NatureInfo[]>([]);
  const [natureBoost, setNatureBoost] = useState<string>('ALL');

  useEffect(() => {
    setLevelUpOverride(defaultLevelUpOverride ?? '');
  }, [defaultLevelUpOverride]);

  useEffect(() => {
    setTmOverride(defaultTmOverride ?? '');
  }, [defaultTmOverride]);

  useEffect(() => {
    void api.listSpecies(gameVersion, query).then((list) => {
      setSpeciesList(list);
      if (list.length > 0 && !list.some((s) => s.speciesId === selectedId)) {
        setSelectedId(list[0].speciesId);
      }
    }).catch(() => setSpeciesList([]));
  }, [gameVersion, query]);

  useEffect(() => {
    if (!selectedId) return;
    void api.getSpeciesDetail(selectedId, gameVersion, 0, levelUpOverride || null, tmOverride || null).then(setDetail).catch(() => setDetail(null));
  }, [selectedId, gameVersion, levelUpOverride, tmOverride]);

  useEffect(() => {
    if (subTab === 'natures' && natures.length === 0) {
      void api.getNatures().then(setNatures).catch(() => setNatures([]));
    }
  }, [subTab, natures.length]);

  const filteredNatures = natures.filter((n) => {
    if (natureBoost === 'ALL') return true;
    if (natureBoost === 'Neutral') return n.isNeutral;
    return n.increasedStat === natureBoost;
  });

  const statRows = detail
    ? [
        { label: 'HP', val: detail.baseStats.hp },
        { label: 'Atk', val: detail.baseStats.atk },
        { label: 'Def', val: detail.baseStats.def },
        { label: 'SpA', val: detail.baseStats.spA },
        { label: 'SpD', val: detail.baseStats.spD },
        { label: 'Spe', val: detail.baseStats.spe },
      ]
    : [];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setSubTab('pokemon')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium cursor-pointer ${
              subTab === 'pokemon' ? 'bg-emerald-600 text-white' : 'bg-[#161c2c] text-slate-300 hover:bg-slate-800'
            }`}
          >
            <BookOpen className="h-3.5 w-3.5" />
            Pokémon ({speciesList.length})
          </button>
          <button
            type="button"
            onClick={() => setSubTab('natures')}
            className={`rounded-lg px-4 py-2 text-xs font-medium cursor-pointer ${
              subTab === 'natures' ? 'bg-emerald-600 text-white' : 'bg-[#161c2c] text-slate-300 hover:bg-slate-800'
            }`}
          >
            Natures (25)
          </button>
        </div>

        <div className="flex flex-wrap items-center gap-3 text-xs text-slate-400">
          <label className="flex items-center gap-1.5">
            <span>Level-Up Gen:</span>
            <select
              aria-label="Level-Up Gen"
              value={levelUpOverride}
              onChange={(e) => setLevelUpOverride(e.target.value)}
              className="rounded-lg border border-[#232c40] bg-[#111622] px-2.5 py-1.5 text-xs text-slate-100"
            >
              {MOVESET_VERSIONS.map((v) => (
                <option key={v.value} value={v.value}>{v.label}</option>
              ))}
            </select>
          </label>
          <label className="flex items-center gap-1.5">
            <span>TM / HM Gen:</span>
            <select
              aria-label="TM / HM Gen"
              value={tmOverride}
              onChange={(e) => setTmOverride(e.target.value)}
              className="rounded-lg border border-[#232c40] bg-[#111622] px-2.5 py-1.5 text-xs text-slate-100"
            >
              {MOVESET_VERSIONS.map((v) => (
                <option key={v.value} value={v.value}>{v.label}</option>
              ))}
            </select>
          </label>
        </div>
      </div>

      {subTab === 'natures' ? (
        <div className="space-y-3">
          <div className="flex flex-wrap gap-1.5">
            {['ALL', 'Atk', 'Def', 'SpA', 'SpD', 'Spe', 'Neutral'].map((f) => (
              <button
                key={f}
                type="button"
                onClick={() => setNatureBoost(f)}
                className={`rounded-md px-3 py-1 text-xs cursor-pointer ${
                  natureBoost === f ? 'bg-sky-600 text-white' : 'bg-[#161c2c] text-slate-300 hover:bg-slate-800'
                }`}
              >
                {f === 'ALL' ? 'All' : f === 'Neutral' ? 'Neutral' : `+${f}`}
              </button>
            ))}
          </div>

          <div className="overflow-x-auto rounded-xl border border-[#232c40] bg-[#111622]">
            <table className="w-full text-left text-sm">
              <thead className="border-b border-[#232c40] text-xs uppercase text-slate-400">
                <tr>
                  <th className="px-4 py-2.5">Nature</th>
                  <th className="px-4 py-2.5">+10% Stat</th>
                  <th className="px-4 py-2.5">-10% Stat</th>
                  <th className="px-4 py-2.5">Effect</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#232c40]/70">
                {filteredNatures.map((n) => (
                  <tr key={n.name} className="hover:bg-[#161c2c]/60">
                    <td className="px-4 py-2 font-medium text-slate-100">{n.name}</td>
                    <td className="px-4 py-2 text-emerald-400">{n.increasedStat ?? '—'}</td>
                    <td className="px-4 py-2 text-rose-400">{n.decreasedStat ?? '—'}</td>
                    <td className="px-4 py-2 text-xs text-slate-400">{n.summary}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      ) : (
        <div className="grid gap-4 lg:grid-cols-12">
          <div className="lg:col-span-4 space-y-2">
            <div className="relative">
              <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
              <input
                type="text"
                placeholder="Search species or #ID..."
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                className="w-full rounded-lg border border-[#232c40] bg-[#111622] pl-9 pr-3 py-2 text-sm text-slate-100"
              />
            </div>

            <div className="max-h-[620px] overflow-y-auto rounded-xl border border-[#232c40] bg-[#111622] divide-y divide-[#232c40]/60">
              {speciesList.slice(0, 200).map((s) => (
                <button
                  key={s.speciesId}
                  type="button"
                  onClick={() => setSelectedId(s.speciesId)}
                  className={`flex w-full items-center justify-between px-3 py-2 text-left hover:bg-[#161c2c] cursor-pointer ${
                    selectedId === s.speciesId ? 'bg-emerald-500/10' : ''
                  }`}
                >
                  <div className="flex items-center gap-2.5">
                    <img src={getSpriteUrl(s.speciesId)} alt={s.name} className="h-9 w-9 object-contain" loading="lazy" />
                    <div>
                      <div className="text-sm font-medium text-slate-100">
                        <span className="text-xs text-slate-500 mr-1 tabular-nums">#{s.speciesId}</span>
                        {s.name}
                      </div>
                      <div className="flex gap-1 mt-0.5">
                        {s.types.map((t) => (
                          <span key={t} className={`rounded border px-1 py-0 text-[10px] ${TYPE_COLORS[t] ?? ''}`}>
                            {t}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                  <span className="text-xs font-mono tabular-nums text-slate-400">BST {s.baseStats.bst}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="lg:col-span-8">
            {!detail ? (
              <div className="rounded-xl border border-dashed border-[#232c40] p-8 text-center text-sm text-slate-400">
                Select a Pokémon to view base stats, full evolution line, level-up moveset, and TMs.
              </div>
            ) : (
              <div className="rounded-xl border border-[#232c40] bg-[#111622] p-5 space-y-6">
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="flex items-center gap-3">
                    <img src={getSpriteUrl(detail.speciesId)} alt={detail.name} className="h-16 w-16 rounded-lg bg-[#0b0e14] p-1" />
                    <div>
                      <h3 className="text-xl font-bold text-slate-100">
                        #{detail.speciesId} {detail.name}
                      </h3>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {detail.types.map((t) => (
                          <span key={t} className={`rounded border px-2 py-0.5 text-xs font-medium ${TYPE_COLORS[t] ?? ''}`}>
                            {t}
                          </span>
                        ))}
                        <span className="text-xs text-slate-400 ml-1">Abilities: {detail.abilities.join(', ') || '—'}</span>
                      </div>
                    </div>
                  </div>
                  <div className="rounded-lg bg-[#161c2c] border border-[#232c40] px-3 py-1.5 text-xs font-semibold tabular-nums text-sky-300">
                    BST {detail.baseStats.bst}
                  </div>
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Base Stats</h4>
                  <div className="space-y-1.5">
                    {statRows.map((s) => {
                      const pct = Math.min(100, Math.round((s.val / 180) * 100));
                      const color = s.val >= 110 ? 'bg-emerald-500' : s.val >= 80 ? 'bg-sky-500' : s.val >= 55 ? 'bg-amber-500' : 'bg-rose-500';
                      return (
                        <div key={s.label} className="flex items-center gap-3 text-xs">
                          <span className="w-8 font-mono text-slate-400">{s.label}</span>
                          <span className="w-8 text-right font-mono font-semibold tabular-nums text-slate-200">{s.val}</span>
                          <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-800">
                            <div className={`h-full ${color}`} style={{ width: `${pct}%` }} />
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>

                <div className="space-y-2">
                  <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">Full Evolution Line</h4>
                  <EvolutionChainStrip
                    chain={detail.evolutionChain}
                    currentSpeciesId={detail.speciesId}
                    onSelectSpecies={setSelectedId}
                  />
                </div>

                <div className="grid gap-4 md:grid-cols-2">
                  <div>
                    <h4 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-400">
                      Level-Up ({detail.levelUpMoves.length}) • {detail.levelUpGameVersion} Gen {detail.levelUpGeneration}
                    </h4>
                    <div className="max-h-64 overflow-y-auto rounded-lg border border-[#232c40] bg-[#0b0e14] divide-y divide-[#232c40]/60 text-xs">
                      {detail.levelUpMoves.map((m, i) => (
                        <div key={`${m.level}-${m.move}-${i}`} className="flex justify-between px-3 py-1.5">
                          <span className="text-slate-200">{m.move}</span>
                          <span className="font-mono tabular-nums text-slate-400">{m.level === 0 ? 'Evo' : `Lv.${m.level}`}</span>
                        </div>
                      ))}
                    </div>
                  </div>

                  <div>
                    <div className="mb-2 flex items-center justify-between gap-2">
                      <h4 className="text-xs font-semibold uppercase tracking-wider text-slate-400">
                        TMs ({detail.tmMoves.length}) • {detail.tmGameVersion} Gen {detail.tmGeneration}
                      </h4>
                      <input
                        type="text"
                        placeholder="Filter TMs..."
                        value={tmFilter}
                        onChange={(e) => setTmFilter(e.target.value)}
                        className="w-28 rounded border border-[#232c40] bg-[#0b0e14] px-2 py-0.5 text-xs text-slate-200"
                      />
                    </div>
                    <div className="max-h-64 overflow-y-auto rounded-lg border border-[#232c40] bg-[#0b0e14] p-2.5 flex flex-wrap gap-1.5 content-start">
                      {detail.tmMoves
                        .filter((m) => !tmFilter.trim() || m.toLowerCase().includes(tmFilter.toLowerCase()))
                        .map((m) => (
                          <span key={m} className="rounded border border-[#232c40] bg-[#161c2c] px-2 py-0.5 text-[11px] text-slate-200">
                            {m}
                          </span>
                        ))}
                    </div>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
