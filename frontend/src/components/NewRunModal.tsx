import { useMemo, useState } from 'react';
import { Gamepad2, Lock, Search, Sparkles, X } from 'lucide-react';
import { locName, useI18n } from '../lib/i18n';
import type { LsGamePackSummary, RulePreset, Ruleset } from '../types';

interface NewRunModalProps {
  packs: LsGamePackSummary[];
  presets: RulePreset[];
  onClose: () => void;
  onCreate: (opts: {
    name: string;
    packId: string;
    gameVersion: string;
    generation: number;
    ruleset: Ruleset;
    isRandomized: boolean;
    freeTeamMode: boolean;
    houseRulesMarkdown: string;
  }) => Promise<void>;
}

const DEFAULT_RULESET: Ruleset = {
  mode: 'Hardcore',
  dupesClause: true,
  shinyClause: true,
  levelCaps: true,
  levelCapsGymsAndLeagueOnly: true,
  teamCapDistance: 0,
  includeKanto: false,
  staticClauseExempt: true,
  blindFlight: false,
  blindFlightLocked: false,
  blindFlightHideTypes: false,
  randomizerImpossibleEvos: false,
  randomizerEasierEvos: false,
  randomizerRemoveTimeEvos: false,
  fuseEverything: false,
  graveyardBoxIndex: null,
  maxLives: 10,
};

export function NewRunModal({ packs, presets, onClose, onCreate }: NewRunModalProps) {
  const { lang, t } = useI18n();
  const [name, setName] = useState('');
  const [search, setSearch] = useState('');
  const [kindFilter, setKindFilter] = useState<'all' | 'official' | 'romhack' | 'fangame' | 'custom'>('all');
  const [selectedPackId, setSelectedPackId] = useState<string>(packs[0]?.id ?? 'emerald');
  const [selectedPresetId, setSelectedPresetId] = useState<string>('');
  const [isRandomized, setIsRandomized] = useState(false);
  const [freeTeamMode, setFreeTeamMode] = useState(false);
  const [blindFlight, setBlindFlight] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return packs.filter((p) => {
      if (kindFilter === 'custom' && !p.isCustom) return false;
      if (kindFilter !== 'all' && kindFilter !== 'custom' && p.kind !== kindFilter) return false;
      if (!q) return true;
      const title = locName(p.names, lang, p.id).toLowerCase();
      return title.includes(q) || p.id.includes(q) || `gen ${p.generation}`.includes(q);
    });
  }, [packs, search, kindFilter, lang]);

  const selectedPack = packs.find((p) => p.id === selectedPackId) ?? packs[0];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedPack || submitting) return;
    setSubmitting(true);
    try {
      const preset = presets.find((p) => p.id === selectedPresetId);
      const baseRuleset = preset ? { ...DEFAULT_RULESET, ...preset.ruleset } : { ...DEFAULT_RULESET };
      await onCreate({
        name: name.trim() || `${locName(selectedPack.names, lang, selectedPack.id)} Run`,
        packId: selectedPack.id,
        gameVersion: selectedPack.gameVersion,
        generation: selectedPack.generation,
        ruleset: { ...baseRuleset, blindFlight: blindFlight || Boolean(baseRuleset.blindFlight) },
        isRandomized,
        freeTeamMode,
        houseRulesMarkdown: preset?.houseRulesMarkdown ?? '',
      });
      onClose();
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <form
        onSubmit={(e) => void handleSubmit(e)}
        className="w-full max-w-2xl rounded-2xl border border-line bg-panel p-5 shadow-2xl space-y-4 max-h-[90vh] overflow-y-auto"
      >
        <div className="flex items-center justify-between">
          <h2 className="text-base font-bold text-ink flex items-center gap-2">
            <Gamepad2 className="h-5 w-5 text-emerald-400" />
            {t.header.newRun}
          </h2>
          <button type="button" onClick={onClose} className="text-ink-muted hover:text-ink cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-xs font-medium text-ink-muted mb-1">Run Name</label>
            <input
              type="text"
              placeholder={selectedPack ? `${locName(selectedPack.names, lang)} Nuzlocke` : 'Emerald Hardcore'}
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full rounded-lg border border-line bg-sunken px-3 py-2 text-sm text-ink"
            />
          </div>
          <div>
            <label className="block text-xs font-medium text-ink-muted mb-1">{t.rules.presets}</label>
            <select
              value={selectedPresetId}
              onChange={(e) => setSelectedPresetId(e.target.value)}
              className="w-full rounded-lg border border-line bg-sunken px-3 py-2 text-sm text-ink"
            >
              <option value="">Default Hardcore Nuzlocke</option>
              {presets.map((pr) => (
                <option key={pr.id} value={pr.id}>
                  {pr.name} ({pr.ruleset.mode})
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="relative flex-1 min-w-[180px]">
              <Search className="h-3.5 w-3.5 absolute left-2.5 top-2.5 text-ink-subtle" />
              <input
                type="text"
                placeholder={`Search ${packs.length} games, hacks & fangames…`}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="w-full rounded-lg border border-line bg-sunken pl-8 pr-3 py-1.5 text-xs text-ink"
              />
            </div>
            <div className="flex flex-wrap gap-1">
              {(['all', 'official', 'romhack', 'fangame', 'custom'] as const).map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setKindFilter(k)}
                  className={`rounded-md px-2 py-1 text-[11px] font-medium capitalize cursor-pointer border ${
                    kindFilter === k
                      ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                      : 'border-line bg-sunken text-ink-muted hover:text-ink'
                  }`}
                >
                  {k === 'romhack' ? 'ROM Hacks' : k === 'fangame' ? 'Infinite Fusion / Fangames' : k}
                </button>
              ))}
            </div>
          </div>

          <div className="grid max-h-56 grid-cols-1 sm:grid-cols-2 gap-1.5 overflow-y-auto rounded-xl border border-line bg-sunken p-2">
            {filtered.map((pack) => {
              const active = pack.id === selectedPackId;
              return (
                <button
                  key={pack.id}
                  type="button"
                  onClick={() => setSelectedPackId(pack.id)}
                  className={`flex items-center justify-between gap-2 rounded-lg border px-2.5 py-2 text-left text-xs transition cursor-pointer ${
                    active
                      ? 'border-emerald-500 bg-emerald-500/15 text-ink'
                      : 'border-transparent hover:border-line hover:bg-panel text-ink-muted'
                  }`}
                >
                  <div className="min-w-0">
                    <div className="truncate font-semibold text-ink">{locName(pack.names, lang, pack.id)}</div>
                    <div className="text-[10px] text-ink-subtle">
                      Gen {pack.generation} • {pack.isCustom ? 'Custom' : pack.kind}
                      {pack.fusion ? ' • Fusion' : ''}
                    </div>
                  </div>
                  {pack.hasEncounters && (
                    <span className="shrink-0 rounded bg-emerald-500/10 px-1.5 py-0.5 text-[10px] text-emerald-400">
                      Full Data
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>

        <div className="flex flex-wrap gap-4 rounded-xl border border-line bg-sunken/70 p-3 text-xs">
          <label className="inline-flex items-center gap-2 cursor-pointer text-ink">
            <input type="checkbox" checked={isRandomized} onChange={(e) => setIsRandomized(e.target.checked)} />
            <Sparkles className="h-3.5 w-3.5 text-amber-400" />
            Randomized Run
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer text-ink">
            <input type="checkbox" checked={freeTeamMode} onChange={(e) => setFreeTeamMode(e.target.checked)} />
            Free Team Mode (manual catches without routes)
          </label>
          <label className="inline-flex items-center gap-2 cursor-pointer text-ink">
            <input type="checkbox" checked={blindFlight} onChange={(e) => setBlindFlight(e.target.checked)} />
            <Lock className="h-3.5 w-3.5 text-violet-400" />
            {t.header.blindFlight}
          </label>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-line px-4 py-2 text-xs text-ink-muted hover:text-ink cursor-pointer"
          >
            {t.common.cancel}
          </button>
          <button
            type="submit"
            disabled={!selectedPack || submitting}
            className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
          >
            {submitting ? 'Creating…' : 'Create Run'}
          </button>
        </div>
      </form>
    </div>
  );
}
