import { useRef, useState } from 'react';
import { Award, Eye, EyeOff, Globe, Heart, Lock, Moon, Plus, Radio, ShieldAlert, Sun, Upload } from 'lucide-react';
import { useBlindFlight } from '../lib/BlindFlightContext';
import { LANGS, useI18n } from '../lib/i18n';
import { useThemePreferences } from '../lib/theme';
import type { GamePack, LsGamePackSummary, RulePreset, Ruleset, Run } from '../types';
import { NewRunModal } from './NewRunModal';

interface TopBarProps {
  runs: Run[];
  activeRun: Run | null;
  games: GamePack[];
  packs?: LsGamePackSummary[];
  presets?: RulePreset[];
  nextLevelCap: number | null;
  showNewModalExternal?: boolean;
  onSetShowNewModalExternal?: (open: boolean) => void;
  onSelectRun: (id: string) => void;
  onCreateRun: (
    name: string,
    gameVersion: string,
    generation: number,
    opts?: {
      packId?: string;
      ruleset?: Ruleset;
      isRandomized?: boolean;
      freeTeamMode?: boolean;
      houseRulesMarkdown?: string;
    },
  ) => Promise<void>;
  onUploadSave: (file: File, createNew: boolean) => Promise<void>;
  onToggleBlindFlight?: () => Promise<void>;
}

export function TopBar({
  runs,
  activeRun,
  games,
  packs = [],
  presets = [],
  nextLevelCap,
  showNewModalExternal,
  onSetShowNewModalExternal,
  onSelectRun,
  onCreateRun,
  onUploadSave,
  onToggleBlindFlight,
}: TopBarProps) {
  const { lang, setLang, t } = useI18n();
  const { theme, setTheme } = useThemePreferences();
  const blind = useBlindFlight();
  const [internalNewModal, setInternalNewModal] = useState(false);
  const showNewModal = showNewModalExternal ?? internalNewModal;
  const setShowNewModal = onSetShowNewModalExternal ?? setInternalNewModal;
  const fileInputRef = useRef<HTMLInputElement>(null);

  const overCapCount =
    activeRun && activeRun.ruleset.levelCaps && nextLevelCap !== null
      ? activeRun.pokemon.filter((p) => p.status === 'Party' && p.level > nextLevelCap).length
      : 0;

  const fallbackPacks: LsGamePackSummary[] =
    packs.length > 0
      ? packs
      : games.map((g, i) => ({
          id: g.key,
          sort: i,
          kind: 'official',
          generation: g.generation,
          dataGeneration: g.generation,
          dexLimit: g.generation >= 4 ? 493 : 386,
          spriteSet: 'modern',
          versionGroup: g.key,
          missingBalls: [],
          regionalForms: false,
          speciesAllowlist: false,
          names: { en: g.title, de: g.title },
          gameVersion: g.versions[0] ?? 'E',
          evolutionOverrideCategories: [],
          hasEncounters: false,
          hasTrainers: false,
          hasLocations: false,
          isCustom: false,
        }));

  const ramEnabled = Boolean(activeRun?.syncConfig?.enabled && activeRun.syncConfig.mode !== 'none');

  return (
    <header className="shell border-b border-line bg-canvas px-4 py-2.5 shadow-sm">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-panel text-ink font-bold border border-line">
            NT
          </div>
          <div>
            <h1 className="text-base font-bold text-ink leading-tight">NuzTracker</h1>
            <p className="text-[11px] text-ink-muted">Gen 1–9 Save & RAM-Synced Nuzlocke Studio</p>
          </div>

          {runs.length > 0 && (
            <select
              aria-label="Active Run"
              className="ml-2 rounded-lg border border-line bg-panel px-3 py-1.5 text-xs font-medium text-ink"
              value={activeRun?.id ?? ''}
              onChange={(e) => onSelectRun(e.target.value)}
            >
              {runs.map((r) => (
                <option key={r.id} value={r.id} className="bg-slate-900 text-slate-100">
                  {r.name} ({r.gameVersion} • Gen {r.generation})
                </option>
              ))}
            </select>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {activeRun && (
            <>
              <span className="inline-flex items-center gap-1 rounded-full border border-line bg-panel px-2.5 py-1 text-xs text-ink tabular-nums">
                <Award className="h-3.5 w-3.5 text-amber-300" />
                {activeRun.badgesCount} {t.header.badges}
              </span>

              {activeRun.ruleset.maxLives != null && (() => {
                const deadCount = activeRun.pokemon.filter((p) => p.status === 'Dead').length;
                const left = Math.max(0, activeRun.ruleset.maxLives - deadCount);
                return (
                  <span
                    className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium tabular-nums ${
                      left <= 2
                        ? 'border-rose-400/70 bg-rose-900/40 text-rose-100'
                        : 'border-line bg-panel text-ink'
                    }`}
                  >
                    <Heart className="h-3.5 w-3.5 text-rose-400 fill-rose-500/40" />
                    {left}/{activeRun.ruleset.maxLives}
                  </span>
                );
              })()}

              {nextLevelCap !== null && (
                <span
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium tabular-nums ${
                    overCapCount > 0
                      ? 'border-rose-400/70 bg-rose-900/40 text-rose-100'
                      : 'border-line bg-panel text-ink'
                  }`}
                >
                  {overCapCount > 0 && <ShieldAlert className="h-3.5 w-3.5" />}
                  {t.header.cap}: Lv.{nextLevelCap}
                  {overCapCount > 0 ? ` (${overCapCount}!)` : ''}
                </span>
              )}

              {onToggleBlindFlight && (
                <button
                  type="button"
                  disabled={blind.locked}
                  title={blind.locked ? t.header.blindLocked : t.header.blindFlight}
                  onClick={() => void onToggleBlindFlight()}
                  className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium cursor-pointer disabled:opacity-70 ${
                    blind.active
                      ? 'border-violet-400 bg-violet-600/30 text-ink'
                      : 'border-line bg-panel text-ink-muted hover:text-ink'
                  }`}
                >
                  {blind.locked ? <Lock className="h-3 w-3" /> : blind.active ? <EyeOff className="h-3 w-3" /> : <Eye className="h-3 w-3" />}
                  {t.header.blindFlight}
                </button>
              )}

              <span
                className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs ${
                  activeRun.watchedSavePath || ramEnabled
                    ? 'border-emerald-400/60 bg-panel text-ink'
                    : 'border-line bg-sunken text-ink-muted'
                }`}
              >
                <Radio className={`h-3 w-3 ${activeRun.watchedSavePath || ramEnabled ? 'animate-pulse text-emerald-300' : ''}`} />
                {ramEnabled ? 'RAM Sync' : activeRun.watchedSavePath ? 'Save Sync' : 'Manual'}
              </span>

              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                className="inline-flex items-center gap-1 rounded-lg border border-line bg-panel px-2.5 py-1.5 text-xs font-medium text-ink hover:bg-hover cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5" />
                Sync Save
              </button>
              <input
                ref={fileInputRef}
                type="file"
                className="hidden"
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  if (f) void onUploadSave(f, false);
                  e.target.value = '';
                }}
              />
            </>
          )}

          <button
            type="button"
            onClick={() => setShowNewModal(true)}
            className="inline-flex items-center gap-1 rounded-lg bg-accent px-2.5 py-1.5 text-xs font-semibold text-accent-ink hover:opacity-90 cursor-pointer"
          >
            <Plus className="h-3.5 w-3.5" />
            {t.header.newRun}
          </button>

          <div className="flex items-center gap-1 border-l border-line pl-2">
            <label className="sr-only" htmlFor="lang-select">Language</label>
            <span className="inline-flex items-center gap-1 rounded-md border border-line bg-panel px-1.5 py-1 text-xs text-ink">
              <Globe className="h-3 w-3 text-ink-muted" />
              <select
                id="lang-select"
                aria-label="Language"
                value={lang}
                onChange={(e) => setLang(e.target.value as (typeof LANGS)[number])}
                className="bg-transparent text-xs font-medium uppercase focus:outline-none cursor-pointer"
              >
                {LANGS.map((l) => (
                  <option key={l} value={l} className="bg-slate-900 text-slate-100 uppercase">
                    {l}
                  </option>
                ))}
              </select>
            </span>

            <button
              type="button"
              aria-label="Toggle Theme"
              onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
              className="rounded-md border border-line bg-panel p-1.5 text-ink hover:bg-hover cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="h-3.5 w-3.5" /> : <Moon className="h-3.5 w-3.5" />}
            </button>
          </div>
        </div>
      </div>

      {showNewModal && (
        <NewRunModal
          packs={fallbackPacks}
          presets={presets}
          onClose={() => setShowNewModal(false)}
          onCreate={async (opts) => {
            await onCreateRun(opts.name, opts.gameVersion, opts.generation, {
              packId: opts.packId,
              ruleset: opts.ruleset,
              isRandomized: opts.isRandomized,
              freeTeamMode: opts.freeTeamMode,
              houseRulesMarkdown: opts.houseRulesMarkdown,
            });
          }}
        />
      )}
    </header>
  );
}
