import { useEffect, useState } from 'react';
import { Bookmark, Download, Eye, Lock, Save, ShieldCheck, Sparkles, Trash2 } from 'lucide-react';
import { api } from '../api';
import { useI18n } from '../lib/i18n';
import type { RulePreset, Ruleset, RulesetMode, Run } from '../types';
import { SafeMarkdown } from './SafeMarkdown';

interface RulesViewProps {
  run: Run;
  onRefreshRun: (updated: Run) => void;
}

export function RulesView({ run, onRefreshRun }: RulesViewProps) {
  const { t } = useI18n();
  const [ruleset, setRuleset] = useState<Ruleset>(run.ruleset);
  const [houseRules, setHouseRules] = useState(run.houseRulesMarkdown ?? '');
  const [previewMd, setPreviewMd] = useState(false);
  const [presets, setPresets] = useState<RulePreset[]>([]);
  const [presetName, setPresetName] = useState('');
  const [saving, setSaving] = useState(false);
  const [savedToast, setSavedToast] = useState(false);

  useEffect(() => {
    setRuleset(run.ruleset);
    setHouseRules(run.houseRulesMarkdown ?? '');
  }, [run.id, run.ruleset, run.houseRulesMarkdown]);

  useEffect(() => {
    void api.listPresets().then(setPresets).catch(() => {});
  }, []);

  const persist = async (nextRuleset: Ruleset, nextMd = houseRules) => {
    setSaving(true);
    try {
      const updated = await api.updateRun(run.id, { ruleset: nextRuleset, houseRulesMarkdown: nextMd });
      onRefreshRun(updated);
      setSavedToast(true);
      setTimeout(() => setSavedToast(false), 1500);
    } finally {
      setSaving(false);
    }
  };

  const exportEncounterOrder = () => {
    const order = run.encounterOrder?.length
      ? run.encounterOrder
      : run.encounters.filter((e) => e.caughtAt).map((e) => e.locationId);
    const lines = order.map((locId, idx) => {
      const enc = run.encounters.find((e) => e.locationId === locId);
      return `${idx + 1}. ${enc?.locationName ?? `Route ${locId}`} — ${enc?.caughtSpeciesName ?? enc?.status ?? 'Entered'}`;
    });
    const blob = new Blob([lines.join('\n') || 'No encounters recorded yet.'], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${run.name.replace(/[^a-z0-9-_]+/gi, '_')}_encounter_order.txt`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const Toggle = ({ label, checked, onChange }: { label: string; checked: boolean; onChange: (val: boolean) => void }) => (
    <label className="flex items-center justify-between gap-3 rounded-xl border border-line bg-sunken px-3 py-2.5 text-xs cursor-pointer">
      <span className="text-ink">{label}</span>
      <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="accent-emerald-500" />
    </label>
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-ink flex items-center gap-2">
          <ShieldCheck className="h-5 w-5 text-emerald-400" />
          {t.rules.title}
        </h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={exportEncounterOrder}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-panel px-3 py-1.5 text-xs text-ink hover:bg-hover cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            {t.rules.exportEncounterOrder}
          </button>
          <button
            type="button"
            disabled={saving}
            onClick={() => void persist(ruleset, houseRules)}
            className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer"
          >
            <Save className="h-3.5 w-3.5" />
            {savedToast ? t.common.copied : t.common.save}
          </button>
        </div>
      </div>

      {/* Mode & Core Clauses */}
      <section className="rounded-2xl border border-line bg-panel p-4 space-y-4">
        <div className="flex flex-wrap items-center gap-3 text-xs">
          <span className="font-semibold text-ink-muted">{t.rules.mode}:</span>
          {(['Hardcore', 'Standard', 'Custom'] as RulesetMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => setRuleset({ ...ruleset, mode: m })}
              className={`rounded-lg border px-3 py-1.5 font-medium cursor-pointer ${
                ruleset.mode === m ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300' : 'border-line bg-sunken text-ink-muted'
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          <Toggle label="Dupes Clause" checked={ruleset.dupesClause} onChange={(v) => setRuleset({ ...ruleset, dupesClause: v })} />
          <Toggle label="Shiny Clause" checked={ruleset.shinyClause} onChange={(v) => setRuleset({ ...ruleset, shinyClause: v })} />
          <Toggle label="Static / Gift Clause Exempt" checked={ruleset.staticClauseExempt ?? true} onChange={(v) => setRuleset({ ...ruleset, staticClauseExempt: v })} />
          <Toggle label="Level Caps" checked={ruleset.levelCaps} onChange={(v) => setRuleset({ ...ruleset, levelCaps: v })} />
          <Toggle label="Caps: Gyms & League Only" checked={ruleset.levelCapsGymsAndLeagueOnly ?? true} onChange={(v) => setRuleset({ ...ruleset, levelCapsGymsAndLeagueOnly: v })} />
          <Toggle label={t.rules.includeKanto} checked={Boolean(ruleset.includeKanto)} onChange={(v) => setRuleset({ ...ruleset, includeKanto: v })} />
        </div>

        <div className="grid gap-3 sm:grid-cols-3 text-xs">
          <div>
            <label className="block text-ink-muted mb-1">{t.rules.capDistance}</label>
            <input
              type="number"
              min={-20}
              max={20}
              value={ruleset.teamCapDistance ?? 0}
              onChange={(e) => setRuleset({ ...ruleset, teamCapDistance: Number(e.target.value) })}
              className="w-full rounded-lg border border-line bg-sunken px-3 py-1.5 text-ink"
            />
          </div>
          <div>
            <label className="block text-ink-muted mb-1">Max Lives (blank = unlimited)</label>
            <input
              type="number"
              min={1}
              max={99}
              value={ruleset.maxLives ?? ''}
              onChange={(e) => setRuleset({ ...ruleset, maxLives: e.target.value ? Number(e.target.value) : null })}
              className="w-full rounded-lg border border-line bg-sunken px-3 py-1.5 text-ink"
            />
          </div>
        </div>
      </section>

      {/* Blind Flight & Randomizer Toggles */}
      <div className="grid gap-6 lg:grid-cols-2">
        <section className="rounded-2xl border border-line bg-panel p-4 space-y-3">
          <h3 className="text-sm font-semibold text-ink flex items-center gap-2">
            <Lock className="h-4 w-4 text-violet-400" />
            {t.rules.blindFlightTitle}
          </h3>
          <p className="text-xs text-ink-muted">{t.rules.blindFlightDesc}</p>
          <div className="space-y-2">
            <Toggle label="Enable Blind Flight" checked={Boolean(ruleset.blindFlight)} onChange={(v) => setRuleset({ ...ruleset, blindFlight: v })} />
            <Toggle label={t.rules.blindFlightLock} checked={Boolean(ruleset.blindFlightLocked)} onChange={(v) => setRuleset({ ...ruleset, blindFlightLocked: v })} />
            <Toggle label={t.rules.blindFlightHideTypes} checked={Boolean(ruleset.blindFlightHideTypes)} onChange={(v) => setRuleset({ ...ruleset, blindFlightHideTypes: v })} />
          </div>
        </section>

        <section className="rounded-2xl border border-line bg-panel p-4 space-y-3">
          <h3 className="text-sm font-semibold text-ink flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-amber-400" />
            {t.rules.randomizerTitle}
          </h3>
          <div className="space-y-2">
            <Toggle label={t.rules.impossibleEvos} checked={Boolean(ruleset.randomizerImpossibleEvos)} onChange={(v) => setRuleset({ ...ruleset, randomizerImpossibleEvos: v })} />
            <Toggle label={t.rules.easierEvos} checked={Boolean(ruleset.randomizerEasierEvos)} onChange={(v) => setRuleset({ ...ruleset, randomizerEasierEvos: v })} />
            <Toggle label={t.rules.removeTimeEvos} checked={Boolean(ruleset.randomizerRemoveTimeEvos)} onChange={(v) => setRuleset({ ...ruleset, randomizerRemoveTimeEvos: v })} />
            <Toggle label={t.rules.fuseEverything} checked={Boolean(ruleset.fuseEverything)} onChange={(v) => setRuleset({ ...ruleset, fuseEverything: v })} />
          </div>
        </section>
      </div>

      {/* Presets */}
      <section className="rounded-2xl border border-line bg-panel p-4 space-y-3">
        <h3 className="text-sm font-semibold text-ink flex items-center gap-2">
          <Bookmark className="h-4 w-4 text-sky-400" />
          {t.rules.presets}
        </h3>
        <div className="flex flex-wrap gap-2">
          <input
            type="text"
            placeholder="Preset name (e.g. Kaizo HC)..."
            value={presetName}
            onChange={(e) => setPresetName(e.target.value)}
            className="rounded-lg border border-line bg-sunken px-3 py-1.5 text-xs text-ink"
          />
          <button
            type="button"
            onClick={async () => {
              if (!presetName.trim()) return;
              const created = await api.savePreset({ name: presetName.trim(), ruleset, houseRulesMarkdown: houseRules });
              setPresets((p) => [created, ...p]);
              setPresetName('');
            }}
            className="rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/25 cursor-pointer"
          >
            {t.rules.savePreset}
          </button>
        </div>
        {presets.length > 0 && (
          <div className="flex flex-wrap gap-2">
            {presets.map((pr) => (
              <div key={pr.id} className="inline-flex items-center gap-2 rounded-lg border border-line bg-sunken px-2.5 py-1.5 text-xs">
                <button
                  type="button"
                  onClick={() => {
                    setRuleset({ ...ruleset, ...pr.ruleset });
                    setHouseRules(pr.houseRulesMarkdown);
                  }}
                  className="font-medium text-ink hover:text-emerald-400 cursor-pointer"
                >
                  Apply: {pr.name}
                </button>
                <button
                  type="button"
                  aria-label={`Delete ${pr.name}`}
                  onClick={async () => {
                    await api.deletePreset(pr.id);
                    setPresets((p) => p.filter((x) => x.id !== pr.id));
                  }}
                  className="text-rose-400 hover:text-rose-300 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* House Rules Markdown */}
      <section className="rounded-2xl border border-line bg-panel p-4 space-y-3">
        <div className="flex items-center justify-between">
          <h3 className="text-sm font-semibold text-ink">{t.rules.houseRules}</h3>
          <button
            type="button"
            onClick={() => setPreviewMd((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-line bg-sunken px-2.5 py-1 text-xs text-ink hover:bg-hover cursor-pointer"
          >
            <Eye className="h-3.5 w-3.5" />
            {previewMd ? t.rules.edit : t.rules.preview}
          </button>
        </div>
        {previewMd ? (
          <div className="rounded-xl border border-line bg-canvas p-4">
            <SafeMarkdown markdown={houseRules} />
          </div>
        ) : (
          <textarea
            rows={6}
            value={houseRules}
            onChange={(e) => setHouseRules(e.target.value)}
            placeholder="- Set Battle Style&#10;- No items in battle&#10;- Shiny clause applies to duplicates"
            className="w-full rounded-xl border border-line bg-sunken p-3 font-mono text-xs text-ink"
          />
        )}
      </section>
    </div>
  );
}
