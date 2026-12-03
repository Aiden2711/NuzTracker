import { useEffect, useMemo, useState } from 'react';
import { Disc3, Search, Sparkles } from 'lucide-react';
import { api } from '../api';
import { locName, typeChipStyle, useI18n } from '../lib/i18n';
import type { LsGamePackSummary, LsTmCompatEntry, ReferenceBundle, Run, TmLearnerResult } from '../types';
import { PokemonSprite } from './PokemonSprite';

interface TmCompatViewProps {
  run: Run;
  bundle: ReferenceBundle | null;
  packs: LsGamePackSummary[];
}

export function TmCompatView({ run, bundle, packs }: TmCompatViewProps) {
  const { lang, t } = useI18n();
  const [query, setQuery] = useState('');
  const [preferredMove, setPreferredMove] = useState('');
  const [machineSource, setMachineSource] = useState<string>();
  const [tutorSource, setTutorSource] = useState('');
  const [catalogResult, setCatalogResult] = useState<{ key: string; data?: Record<string, LsTmCompatEntry> }>();
  const [learnerResult, setLearnerResult] = useState<{ key: string; data?: TmLearnerResult[] }>();
  const gameId = bundle?.game.id ?? '';
  const defaultMachineSource = packs.find((pack) => pack.kind === 'official' && pack.gameVersion === run.ruleset.tmVersionOverride)?.id ?? '';
  const selectedMachineSource = machineSource ?? defaultMachineSource;
  const machinePackId = selectedMachineSource || gameId;
  const tutorPackId = tutorSource || gameId;
  const catalogKey = JSON.stringify([machinePackId, tutorPackId]);
  const useDefaultCatalog = machinePackId === gameId && tutorPackId === gameId;
  const catalog = useDefaultCatalog ? bundle?.tmCompat : catalogResult?.key === catalogKey ? catalogResult.data : undefined;

  const sourceGroups = useMemo(() => {
    const groups = new Map<number, LsGamePackSummary[]>();
    const seen = new Set<string>();
    for (const pack of packs) {
      if (pack.kind !== 'official' || seen.has(pack.versionGroup)) continue;
      seen.add(pack.versionGroup);
      const group = groups.get(pack.generation) ?? [];
      group.push(pack);
      groups.set(pack.generation, group);
    }
    return [...groups].sort(([a], [b]) => a - b);
  }, [packs]);

  const availableMoves = useMemo(() => {
    if (!bundle || !catalog) return [];
    const q = query.trim().toLowerCase();
    return Object.entries(catalog)
      .map(([slug, compat]) => ({
        slug,
        info: bundle.moves[slug],
        name: bundle.moves[slug] ? locName(bundle.moves[slug].names, lang, slug) : slug,
        compat,
      }))
      .filter((m) => !q || m.name.toLowerCase().includes(q) || m.slug.includes(q))
      .sort((a, b) => a.name.localeCompare(b.name, lang));
  }, [bundle, catalog, query, lang]);

  useEffect(() => {
    if (!gameId || useDefaultCatalog) return;
    let active = true;
    void api.getTmCatalog(machinePackId, tutorPackId)
      .then((data) => { if (active) setCatalogResult({ key: catalogKey, data }); })
      .catch(() => { if (active) setCatalogResult({ key: catalogKey }); });
    return () => { active = false; };
  }, [gameId, useDefaultCatalog, machinePackId, tutorPackId, catalogKey]);

  const selectedMove = availableMoves.find((move) => move.slug === preferredMove)?.slug ?? availableMoves[0]?.slug ?? '';
  const learnerKey = JSON.stringify([catalogKey, selectedMove]);
  const learners = learnerResult?.key === learnerKey ? learnerResult.data ?? [] : [];

  useEffect(() => {
    if (!selectedMove) return;
    let active = true;
    void api
      .queryTmCompat(machinePackId, selectedMove, run.id, tutorPackId)
      .then((res) => {
        if (active) setLearnerResult({ key: learnerKey, data: res.learners });
      })
      .catch(() => {
        if (active) setLearnerResult({ key: learnerKey });
      });
    return () => {
      active = false;
    };
  }, [selectedMove, machinePackId, tutorPackId, learnerKey, run.id, run.pokemon]);

  if (!bundle) {
    return <div className="p-8 text-center text-sm text-ink-muted">{t.common.loading}</div>;
  }

  const moveInfo = selectedMove ? bundle.moves[selectedMove] : undefined;
  const sourceSelect = (label: string, source: string, setSource: (id: string) => void) => (
    <label className="grid gap-1 text-xs text-ink-muted">
      {label}
      <select value={source} onChange={(e) => setSource(e.target.value)} className="rounded-lg border border-line bg-panel px-3 py-2 text-ink">
        <option value="">Run game · {locName(bundle.game.names, lang, gameId)}</option>
        {sourceGroups.map(([generation, group]) => (
          <optgroup key={generation} label={`Generation ${generation}`}>
            {group.map((pack) => <option key={pack.id} value={pack.id}>{locName(pack.names, lang, pack.id)}</option>)}
          </optgroup>
        ))}
      </select>
    </label>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-ink flex items-center gap-2">
          <Disc3 className="h-5 w-5 text-emerald-400" />
          {t.tms.title}
        </h2>
        <div className="relative w-full sm:w-72">
          <Search className="h-4 w-4 absolute left-3 top-2.5 text-ink-subtle" />
          <input
            type="text"
            aria-label={t.tms.searchMove}
            placeholder={t.tms.searchMove}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full rounded-lg border border-line bg-panel pl-9 pr-3 py-2 text-xs text-ink"
          />
        </div>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        {sourceSelect('TM / HM compatibility source', selectedMachineSource, setMachineSource)}
        {sourceSelect('Tutor compatibility source', tutorSource, setTutorSource)}
      </div>

      <div className="grid gap-4 lg:grid-cols-3">
        <div className="rounded-xl border border-line bg-panel p-2 max-h-[520px] overflow-y-auto space-y-1">
          {!catalog ? (
            <p className="p-3 text-xs text-ink-muted">{catalogResult?.key === catalogKey ? 'Could not load compatibility data.' : t.common.loading}</p>
          ) : availableMoves.length === 0 && (
            <p className="p-3 text-xs text-ink-muted">No moves match the selected sources and search.</p>
          )}
          {availableMoves.map((m) => (
            <button
              key={m.slug}
              type="button"
              aria-pressed={selectedMove === m.slug}
              onClick={() => setPreferredMove(m.slug)}
              className={`w-full flex items-center justify-between gap-2 rounded-lg px-3 py-2 text-left text-xs cursor-pointer ${
                selectedMove === m.slug ? 'bg-emerald-500/20 border border-emerald-500/40 text-ink' : 'hover:bg-sunken text-ink-muted'
              }`}
            >
              <span className="font-medium truncate">{m.name}</span>
              <div className="flex items-center gap-1 shrink-0">
                {m.info && (
                  <span style={typeChipStyle(m.info.type)} className="rounded px-1.5 py-0.5 text-[10px] font-bold uppercase">
                    {m.info.type}
                  </span>
                )}
                {m.compat.machine && (
                  <span className="rounded bg-sunken px-1.5 py-0.5 text-[10px] uppercase text-ink-subtle">
                    {m.compat.machine.kind}
                  </span>
                )}
                {!!m.compat.tutor?.length && <span className="rounded bg-sunken px-1.5 py-0.5 text-[10px] uppercase text-ink-subtle">Tutor</span>}
              </div>
            </button>
          ))}
        </div>

        <div className="lg:col-span-2 rounded-xl border border-line bg-panel p-4 space-y-4">
          {moveInfo && (
            <div className="border-b border-line pb-3">
              <div className="flex flex-wrap items-center gap-2">
                <h3 className="text-base font-bold text-ink">{locName(moveInfo.names, lang, selectedMove)}</h3>
                <span style={typeChipStyle(moveInfo.type)} className="rounded px-2 py-0.5 text-[11px] font-bold uppercase">
                  {moveInfo.type}
                </span>
                <span className="rounded bg-sunken px-2 py-0.5 text-[11px] text-ink-muted uppercase">{moveInfo.damageClass}</span>
              </div>
              <div className="mt-1 text-xs text-ink-muted flex flex-wrap gap-4 tabular-nums">
                <span>Power: {moveInfo.power ?? '—'}</span>
                <span>Acc: {moveInfo.accuracy ?? '—'}%</span>
                <span>PP: {moveInfo.pp ?? '—'}</span>
              </div>
              {moveInfo.flavor && <p className="mt-2 text-xs text-ink-subtle">{moveInfo.flavor}</p>}
              {!useDefaultCatalog && <p className="mt-2 text-xs text-ink-subtle">Move details use the run game’s data.</p>}
            </div>
          )}

          {selectedMove && <div>
            <h4 className="text-xs font-semibold uppercase tracking-wider text-ink-subtle mb-2">
              {t.tms.learnersTitle} ({learners.length})
            </h4>
            {learnerResult?.key !== learnerKey ? (
              <p className="text-xs text-ink-muted">{t.common.loading}</p>
            ) : !learnerResult.data ? (
              <p className="text-xs text-ink-muted">Could not load compatible Pokémon.</p>
            ) : learners.length === 0 ? (
              <p className="text-xs text-ink-muted py-6 text-center">{t.tms.noLearners}</p>
            ) : (
              <div className="grid gap-2 sm:grid-cols-2">
                {learners.map((l) => (
                  <div
                    key={l.pokemonId}
                    className="flex items-center justify-between gap-2 rounded-xl border border-line bg-sunken p-2.5 text-xs"
                  >
                    <div className="flex items-center gap-2.5 min-w-0">
                      <PokemonSprite
                        speciesId={l.speciesId}
                        bodySpeciesId={l.fusionBodySpeciesId}
                        packId={bundle.game.id}
                        spriteSet={bundle.game.spriteSet}
                        alt={l.speciesName}
                        className="h-10 w-10 object-contain shrink-0"
                      />
                      <div className="min-w-0">
                        <div className="font-semibold text-ink truncate">{l.nickname || l.speciesName}</div>
                        <div className="text-[10px] text-ink-subtle">
                          Lv.{l.level} • {l.status}
                          {l.fusionBodySpeciesId && (
                            <span className="ml-1 inline-flex items-center gap-0.5 text-emerald-400">
                              <Sparkles className="h-2.5 w-2.5" /> Fused
                            </span>
                          )}
                        </div>
                      </div>
                    </div>
                    <div className="flex gap-1 shrink-0">
                      {l.methods.map((m) => (
                        <span key={m} className="rounded bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-emerald-300">
                          {m}
                        </span>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>}
        </div>
      </div>
    </div>
  );
}
