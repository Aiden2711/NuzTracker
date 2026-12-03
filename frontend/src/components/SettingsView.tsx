import { useRef, useState } from 'react';
import { Database, Download, PackagePlus, Palette, Radio, Trash2, Upload } from 'lucide-react';
import { api } from '../api';
import { buildPackFromText, hasErrors, SPRITE_SET_IDS, validateBundle, type PackIssue } from '../lib/gamePack';
import { LANG_LABELS, LANGS, useI18n } from '../lib/i18n';
import { SHELL_COLORS, SHELL_HEX, THEMES, UI_SCALE_STEPS, useThemePreferences } from '../lib/theme';
import type { LsGamePackSummary, Ruleset, RulesetMode, Run } from '../types';
import { AutoTrackingSettings } from './AutoTrackingSettings';
import { MOVESET_VERSIONS } from './PokedexView';
import { StreamOverlaySettings } from './StreamOverlaySettings';

interface SettingsViewProps {
  run: Run;
  packs?: LsGamePackSummary[];
  onUpdateRuleset: (ruleset: Ruleset) => Promise<void>;
  onSetWatchPath: (path: string | null) => Promise<void>;
  onImportJson: (run: Run) => Promise<void>;
  onDeleteRun: () => Promise<void>;
  onRefreshRun?: (updated: Run) => void;
  onReloadPacks?: () => Promise<void>;
}

export function SettingsView({
  run,
  packs = [],
  onUpdateRuleset,
  onSetWatchPath,
  onImportJson,
  onDeleteRun,
  onRefreshRun,
  onReloadPacks,
}: SettingsViewProps) {
  const { lang, setLang, t } = useI18n();
  const { theme, setTheme, shellColor, setShellColor, scaleIndex, setScaleIndex } = useThemePreferences();
  const [watchInput, setWatchInput] = useState(run.watchedSavePath ?? '');
  const [watchMsg, setWatchMsg] = useState<string | null>(null);
  const jsonInputRef = useRef<HTMLInputElement>(null);
  const packInputRef = useRef<HTMLInputElement>(null);
  const backupInputRef = useRef<HTMLInputElement>(null);

  // Custom Pack quick text builder state
  const [packIdInput, setPackIdInput] = useState('custom-my-hack');
  const [packNameInput, setPackNameInput] = useState('My Custom Hack');
  const [packGen, setPackGen] = useState(3);
  const [packSpriteSet, setPackSpriteSet] = useState<string>('emerald');
  const [routesText, setRoutesText] = useState('Starter (static)\nRoute 101\nRoute 102');
  const [capsText, setCapsText] = useState('Roxanne @ Rustboro [15] (Stone Badge)\nBrawly @ Dewford [19] (Knuckle Badge)');
  const [packIssues, setPackIssues] = useState<PackIssue[]>([]);
  const [backupMsg, setBackupMsg] = useState<string | null>(null);

  const applyPreset = (mode: RulesetMode) => {
    if (mode === 'Hardcore') {
      void onUpdateRuleset({ ...run.ruleset, mode, dupesClause: true, shinyClause: true, levelCaps: true });
    } else if (mode === 'Standard') {
      void onUpdateRuleset({ ...run.ruleset, mode, dupesClause: true, shinyClause: true, levelCaps: false });
    } else {
      void onUpdateRuleset({ ...run.ruleset, mode });
    }
  };

  const saveWatch = async (e: React.FormEvent) => {
    e.preventDefault();
    setWatchMsg(null);
    try {
      await onSetWatchPath(watchInput.trim() || null);
      setWatchMsg(watchInput.trim() ? 'Live watcher active!' : 'Watcher stopped.');
    } catch (err) {
      setWatchMsg(err instanceof Error ? err.message : 'Failed to set watcher');
    }
  };

  const exportJson = () => {
    const blob = new Blob([JSON.stringify(run, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${run.name.replace(/\s+/g, '_').toLowerCase()}.nuztracker.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSaveTextPack = async () => {
    const builtInIds = packs.filter((p) => !p.isCustom).map((p) => p.id);
    const bundle = buildPackFromText({
      id: packIdInput.trim(),
      name: packNameInput.trim() || packIdInput.trim(),
      generation: packGen,
      dexLimit: packGen >= 5 ? 649 : packGen >= 4 ? 493 : 386,
      spriteSet: packSpriteSet,
      versionGroup: packGen >= 4 ? 'platinum' : 'emerald',
      routesText,
      capsText,
    });
    const issues = validateBundle(bundle, { builtInIds, custom: true });
    setPackIssues(issues);
    if (hasErrors(issues)) return;
    const res = await api.saveCustomPack(bundle);
    setPackIssues(res.issues as PackIssue[]);
    if (res.packId) {
      await onReloadPacks?.();
    }
  };

  const customPacks = packs.filter((p) => p.isCustom);

  return (
    <div className="max-w-3xl space-y-6">
      {/* Appearance & Language */}
      <section className="rounded-xl border border-line bg-panel p-5 space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-ink flex items-center gap-2">
          <Palette className="h-4 w-4 text-emerald-400" />
          {t.settings.appearance}
        </h2>
        <div className="grid gap-4 sm:grid-cols-2 text-xs">
          <div>
            <div className="text-ink-muted mb-1.5">{t.settings.theme}</div>
            <div className="flex gap-1.5">
              {THEMES.map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setTheme(m)}
                  className={`rounded-lg border px-3 py-1.5 capitalize cursor-pointer ${
                    theme === m ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300' : 'border-line bg-sunken text-ink-muted'
                  }`}
                >
                  {m}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-ink-muted mb-1.5">{t.settings.shellColor}</div>
            <div className="flex gap-2">
              {SHELL_COLORS.map((c) => (
                <button
                  key={c}
                  type="button"
                  title={c}
                  aria-label={`Shell ${c}`}
                  onClick={() => setShellColor(c)}
                  style={{ backgroundColor: SHELL_HEX[c] }}
                  className={`h-7 w-7 rounded-full border-2 cursor-pointer ${
                    shellColor === c ? 'border-white ring-2 ring-emerald-400' : 'border-transparent opacity-80'
                  }`}
                />
              ))}
            </div>
          </div>

          <div>
            <div className="text-ink-muted mb-1.5">{t.settings.uiScale}: {UI_SCALE_STEPS[scaleIndex]}</div>
            <input
              type="range"
              min={0}
              max={UI_SCALE_STEPS.length - 1}
              value={scaleIndex}
              onChange={(e) => setScaleIndex(Number(e.target.value))}
              className="w-full accent-emerald-500"
            />
          </div>

          <div>
            <div className="text-ink-muted mb-1.5">{t.settings.language}</div>
            <select
              value={lang}
              onChange={(e) => setLang(e.target.value as (typeof LANGS)[number])}
              className="w-full rounded-lg border border-line bg-sunken px-3 py-1.5 text-ink"
            >
              {LANGS.map((l) => (
                <option key={l} value={l}>
                  {LANG_LABELS[l]}
                </option>
              ))}
            </select>
          </div>
        </div>
      </section>

      {/* Emulator RAM Auto-Tracking */}
      {onRefreshRun && <AutoTrackingSettings run={run} onRefreshRun={onRefreshRun} />}

      {/* OBS Stream Overlay Builder */}
      {onRefreshRun && <StreamOverlaySettings run={run} onRefreshRun={onRefreshRun} />}

      {/* Live Save File Watcher */}
      <section className="rounded-xl border border-line bg-panel p-5 space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-ink">Live Save File Watcher</h2>
        <p className="text-xs text-ink-muted">
          Point to the game's in-game save (e.g. <code>C:\Saves\Emerald.sav</code>, <code>.srm</code>, <code>.dsv</code> or <code>main</code>).
          NuzTracker updates when the emulator writes that file.
        </p>
        <form onSubmit={saveWatch} className="flex flex-wrap gap-2">
          <input
            type="text"
            placeholder="C:\Path\To\Your\save.sav or Switch dump folder"
            value={watchInput}
            onChange={(e) => setWatchInput(e.target.value)}
            className="flex-1 min-w-[220px] rounded-lg border border-line bg-sunken px-3 py-2 text-xs text-ink"
          />
          <button type="submit" className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3 py-2 text-xs font-medium text-white hover:bg-emerald-500 cursor-pointer">
            <Radio className="h-3.5 w-3.5" />
            Save Watcher
          </button>
        </form>
        {watchMsg && <p className="text-xs text-sky-300">{watchMsg}</p>}
      </section>

      {/* Ruleset Quick Editor (preserved for backwards compat) */}
      <section className="rounded-xl border border-line bg-panel p-5 space-y-4">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-ink">Quick Ruleset</h2>
        <div className="flex gap-2">
          {(['Standard', 'Hardcore', 'Custom'] as RulesetMode[]).map((m) => (
            <button
              key={m}
              type="button"
              onClick={() => applyPreset(m)}
              className={`rounded-lg px-3 py-1.5 text-xs font-medium cursor-pointer ${
                run.ruleset.mode === m ? 'bg-emerald-600 text-white' : 'bg-sunken text-ink-muted'
              }`}
            >
              {m}
            </button>
          ))}
        </div>

        <div className="space-y-2 text-xs text-ink">
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={run.ruleset.dupesClause} onChange={(e) => void onUpdateRuleset({ ...run.ruleset, mode: 'Custom', dupesClause: e.target.checked })} />
            Dupes / Species Clause
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={run.ruleset.shinyClause} onChange={(e) => void onUpdateRuleset({ ...run.ruleset, mode: 'Custom', shinyClause: e.target.checked })} />
            Shiny Clause
          </label>
          <label className="flex items-center gap-2 cursor-pointer">
            <input type="checkbox" checked={run.ruleset.levelCaps} onChange={(e) => void onUpdateRuleset({ ...run.ruleset, mode: 'Custom', levelCaps: e.target.checked })} />
            Enforce Level Cap Warnings
          </label>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 text-xs">
          <div>
            <label className="block text-ink-muted mb-1">Graveyard PC Box (1-based)</label>
            <input
              type="number"
              min={1}
              max={32}
              value={run.ruleset.graveyardBoxIndex !== null ? run.ruleset.graveyardBoxIndex + 1 : ''}
              onChange={(e) => void onUpdateRuleset({ ...run.ruleset, graveyardBoxIndex: e.target.value ? Number(e.target.value) - 1 : null })}
              className="w-36 rounded-lg border border-line bg-sunken px-3 py-1.5 text-ink"
            />
          </div>
          <div>
            <label className="block text-ink-muted mb-1">Max Lives (blank = unlimited)</label>
            <input
              type="number"
              min={1}
              max={50}
              value={run.ruleset.maxLives ?? ''}
              onChange={(e) => void onUpdateRuleset({ ...run.ruleset, maxLives: e.target.value ? Math.max(1, Math.min(50, Number(e.target.value))) : null })}
              className="w-36 rounded-lg border border-line bg-sunken px-3 py-1.5 text-ink"
            />
          </div>
          <div>
            <label className="block text-ink-muted mb-1">Default Level-Up Gen Override</label>
            <select value={run.ruleset.levelUpVersionOverride ?? ''} onChange={(e) => void onUpdateRuleset({ ...run.ruleset, levelUpVersionOverride: e.target.value || null })} className="w-full rounded-lg border border-line bg-sunken px-3 py-1.5 text-ink">
              {MOVESET_VERSIONS.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
            </select>
          </div>
          <div>
            <label className="block text-ink-muted mb-1">Default TM / HM Gen Override</label>
            <select value={run.ruleset.tmVersionOverride ?? ''} onChange={(e) => void onUpdateRuleset({ ...run.ruleset, tmVersionOverride: e.target.value || null })} className="w-full rounded-lg border border-line bg-sunken px-3 py-1.5 text-ink">
              {MOVESET_VERSIONS.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
            </select>
          </div>
        </div>
      </section>

      {/* Custom Game Packs */}
      <section className="rounded-xl border border-line bg-panel p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-ink flex items-center gap-2">
            <PackagePlus className="h-4 w-4 text-amber-400" />
            {t.settings.customPacks}
          </h2>
          <button
            type="button"
            onClick={() => packInputRef.current?.click()}
            className="inline-flex items-center gap-1 rounded-lg border border-line bg-sunken px-2.5 py-1.5 text-xs text-ink hover:bg-hover cursor-pointer"
          >
            <Upload className="h-3.5 w-3.5" /> Import Bundle JSON
          </button>
          <input
            ref={packInputRef}
            type="file"
            accept=".json"
            className="hidden"
            onChange={async (e) => {
              const f = e.target.files?.[0];
              if (f) {
                const parsed = JSON.parse(await f.text());
                const res = await api.saveCustomPack(parsed);
                setPackIssues(res.issues as PackIssue[]);
                if (res.packId) await onReloadPacks?.();
              }
              e.target.value = '';
            }}
          />
        </div>

        <div className="grid gap-3 sm:grid-cols-4 text-xs">
          <input type="text" value={packIdInput} onChange={(e) => setPackIdInput(e.target.value)} placeholder="custom-id" className="rounded-lg border border-line bg-sunken px-2.5 py-1.5 text-ink" />
          <input type="text" value={packNameInput} onChange={(e) => setPackNameInput(e.target.value)} placeholder="Pack Display Name" className="rounded-lg border border-line bg-sunken px-2.5 py-1.5 text-ink" />
          <input type="number" min={1} max={9} value={packGen} onChange={(e) => setPackGen(Number(e.target.value))} className="rounded-lg border border-line bg-sunken px-2.5 py-1.5 text-ink" />
          <select value={packSpriteSet} onChange={(e) => setPackSpriteSet(e.target.value)} className="rounded-lg border border-line bg-sunken px-2.5 py-1.5 text-ink">
            {SPRITE_SET_IDS.map((s) => <option key={s} value={s}>{s}</option>)}
          </select>
        </div>
        <div className="grid gap-3 sm:grid-cols-2 text-xs">
          <textarea rows={3} value={routesText} onChange={(e) => setRoutesText(e.target.value)} placeholder="One route per line" className="rounded-lg border border-line bg-sunken p-2 font-mono text-ink" />
          <textarea rows={3} value={capsText} onChange={(e) => setCapsText(e.target.value)} placeholder="Boss @ Location [Cap] (Badge)" className="rounded-lg border border-line bg-sunken p-2 font-mono text-ink" />
        </div>
        <button type="button" onClick={() => void handleSaveTextPack()} className="rounded-lg bg-amber-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-amber-500 cursor-pointer">
          Validate &amp; Save Custom Pack
        </button>

        {packIssues.length > 0 && (
          <div className="space-y-1 text-xs">
            {packIssues.map((iss, idx) => (
              <div key={idx} className={iss.level === 'error' ? 'text-rose-400' : 'text-amber-300'}>
                [{iss.file}:{iss.at}] {iss.message}
              </div>
            ))}
          </div>
        )}

        {customPacks.length > 0 && (
          <div className="flex flex-wrap gap-2 text-xs">
            {customPacks.map((cp) => (
              <div key={cp.id} className="inline-flex items-center gap-2 rounded-lg border border-line bg-sunken px-2.5 py-1">
                <span className="text-ink font-medium">{cp.names.en ?? cp.id}</span>
                <button
                  type="button"
                  onClick={async () => {
                    await api.deleteCustomPack(cp.id);
                    await onReloadPacks?.();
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

      {/* Run JSON & Full Backup */}
      <section className="rounded-xl border border-line bg-panel p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={exportJson} className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-sunken px-3 py-2 text-xs text-ink hover:bg-hover cursor-pointer">
              <Download className="h-3.5 w-3.5" /> Export Run JSON
            </button>
            <button type="button" onClick={() => jsonInputRef.current?.click()} className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-sunken px-3 py-2 text-xs text-ink hover:bg-hover cursor-pointer">
              <Upload className="h-3.5 w-3.5" /> Import Run JSON
            </button>
            <input
              ref={jsonInputRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) await onImportJson(JSON.parse(await f.text()) as Run);
                e.target.value = '';
              }}
            />

            <button
              type="button"
              onClick={async () => {
                const data = await api.exportBackup();
                const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `nuztracker-backup-${new Date().toISOString().slice(0, 10)}.json`;
                a.click();
                URL.revokeObjectURL(url);
              }}
              className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-2 text-xs text-sky-300 hover:bg-sky-500/25 cursor-pointer"
            >
              <Database className="h-3.5 w-3.5" /> Export Full Backup
            </button>
            <button
              type="button"
              onClick={() => backupInputRef.current?.click()}
              className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-sunken px-3 py-2 text-xs text-ink hover:bg-hover cursor-pointer"
            >
              <Upload className="h-3.5 w-3.5" /> Restore Backup
            </button>
            <input
              ref={backupInputRef}
              type="file"
              accept=".json"
              className="hidden"
              onChange={async (e) => {
                const f = e.target.files?.[0];
                if (f) {
                  const res = await api.importBackup(JSON.parse(await f.text()));
                  setBackupMsg(`Imported ${res.importedRuns} runs & ${res.importedPresets} presets.`);
                }
                e.target.value = '';
              }}
            />
          </div>

          <button
            type="button"
            onClick={() => void onDeleteRun()}
            className="inline-flex items-center gap-1.5 rounded-lg bg-rose-600/20 border border-rose-600/40 px-3 py-2 text-xs text-rose-300 hover:bg-rose-600/30 cursor-pointer"
          >
            <Trash2 className="h-3.5 w-3.5" /> Delete Run
          </button>
        </div>
        {backupMsg && <p className="text-xs text-emerald-400">{backupMsg}</p>}
      </section>
    </div>
  );
}
