import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Archive,
  BarChart3,
  BookMarked,
  BookOpen,
  Compass,
  Crosshair,
  Disc3,
  GitCompareArrows,
  Home,
  LayoutDashboard,
  Map,
  Settings,
  ShieldCheck,
  Swords,
  Upload,
} from 'lucide-react';
import { api, subscribeRunEvents } from './api';
import { BlindFlightProvider } from './lib/BlindFlightContext';
import { I18nProvider, useI18n } from './lib/i18n';
import { ThemeProvider } from './lib/theme';
import { BattleCatchView } from './components/BattleCatchView';
import { BoxGraveyardView } from './components/BoxGraveyardView';
import { CompareView } from './components/CompareView';
import { DiffBanner } from './components/DiffBanner';
import { EncountersView } from './components/EncountersView';
import { GuidesView } from './components/GuidesView';
import { JourneyView } from './components/JourneyView';
import { OverlayPage } from './components/OverlayPage';
import { PartyView } from './components/PartyView';
import { PokedexView } from './components/PokedexView';
import { RulesView } from './components/RulesView';
import { RunHomeView } from './components/RunHomeView';
import { SettingsView } from './components/SettingsView';
import { StatsView } from './components/StatsView';
import { StrategyView } from './components/StrategyView';
import { TmCompatView } from './components/TmCompatView';
import { TopBar } from './components/TopBar';
import type { BattleOpponent, GamePack, LsGamePackSummary, ReferenceBundle, RulePreset, Run } from './types';

type Tab =
  | 'home'
  | 'dashboard'
  | 'encounters'
  | 'box'
  | 'battle'
  | 'journey'
  | 'tms'
  | 'strategy'
  | 'pokedex'
  | 'compare'
  | 'guides'
  | 'rules'
  | 'stats'
  | 'settings';

function AppInner() {
  const { lang, t } = useI18n();
  const [runs, setRuns] = useState<Run[]>([]);
  const [games, setGames] = useState<GamePack[]>([]);
  const [packs, setPacks] = useState<LsGamePackSummary[]>([]);
  const [presets, setPresets] = useState<RulePreset[]>([]);
  const [activeId, setActiveId] = useState<string | null>(null);
  const [tab, setTab] = useState<Tab>('home');
  const [error, setError] = useState<string | null>(null);
  const [nextCap, setNextCap] = useState<number | null>(null);
  const [bundle, setBundle] = useState<ReferenceBundle | null>(null);
  const [liveOpponent, setLiveOpponent] = useState<BattleOpponent | null>(null);
  const [showNewModal, setShowNewModal] = useState(false);
  const dropInputRef = useRef<HTMLInputElement>(null);

  const activeRun = runs.find((r) => r.id === activeId) ?? null;

  const reloadMeta = useCallback(async () => {
    try {
      const [pList, prList] = await Promise.all([api.listPacks(), api.listPresets()]);
      setPacks(pList);
      setPresets(prList);
    } catch {
      // optional on lightweight test servers
    }
  }, []);

  useEffect(() => {
    void Promise.all([api.listRuns(), api.listGames()])
      .then(([rList, gList]) => {
        setRuns(rList);
        setGames(gList);
        if (rList.length > 0) setActiveId(rList[0].id);
      })
      .catch((err) => setError(err instanceof Error ? err.message : 'Failed to load data'));
    void reloadMeta();
  }, [reloadMeta]);

  useEffect(() => {
    if (!activeRun) {
      setNextCap(null);
      setBundle(null);
      setLiveOpponent(null);
      return;
    }

    let cancelled = false;
    void api
      .getBosses(activeRun.id)
      .then((b) => { if (!cancelled) setNextCap(b.nextLevelCap); })
      .catch(() => { if (!cancelled) setNextCap(null); });

    const packId = activeRun.packId || 'firered';
    void api
      .getReferenceBundle(packId, lang)
      .then((b) => { if (!cancelled) setBundle(b); })
      .catch(() => { if (!cancelled) setBundle(null); });

    void api
      .getSyncStatus(activeRun.id)
      .then((st) => { if (!cancelled) setLiveOpponent(st.opponent ?? null); })
      .catch(() => {});

    const unsub = subscribeRunEvents(
      activeRun.id,
      (updated) => {
        setRuns((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      },
      (msg) => setError(msg),
      (opp) => setLiveOpponent(opp),
    );
    return () => {
      cancelled = true;
      unsub();
    };
  }, [activeRun?.id, activeRun?.packId, activeRun?.badgesCount, lang]);

  const upsertRun = (updated: Run) => {
    setRuns((prev) => {
      const exists = prev.some((r) => r.id === updated.id);
      return exists ? prev.map((r) => (r.id === updated.id ? updated : r)) : [updated, ...prev];
    });
    setActiveId(updated.id);
  };

  const handleUploadSave = async (file: File, createNew: boolean) => {
    setError(null);
    try {
      if (createNew || !activeRun) {
        const created = await api.createRunFromSave(file);
        upsertRun(created);
      } else {
        const res = await api.importSaveIntoRun(activeRun.id, file);
        upsertRun(res.run);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to parse save file');
    }
  };

  const handleToggleBlindFlight = async () => {
    if (!activeRun || activeRun.ruleset.blindFlightLocked) return;
    const updated = await api.updateRun(activeRun.id, {
      ruleset: { ...activeRun.ruleset, blindFlight: !activeRun.ruleset.blindFlight },
    });
    upsertRun(updated);
  };

  const tabs: { id: Tab; label: string; icon: React.ReactNode }[] = [
    { id: 'home', label: t.nav.home, icon: <Home className="h-4 w-4" /> },
    { id: 'dashboard', label: t.nav.party, icon: <LayoutDashboard className="h-4 w-4" /> },
    { id: 'encounters', label: t.nav.encounters, icon: <Compass className="h-4 w-4" /> },
    { id: 'box', label: t.nav.box, icon: <Archive className="h-4 w-4" /> },
    { id: 'battle', label: t.nav.battle, icon: <Crosshair className="h-4 w-4" /> },
    { id: 'journey', label: t.nav.journey, icon: <Map className="h-4 w-4" /> },
    { id: 'tms', label: t.nav.tms, icon: <Disc3 className="h-4 w-4" /> },
    { id: 'strategy', label: t.nav.strategy, icon: <Swords className="h-4 w-4" /> },
    { id: 'pokedex', label: t.nav.pokedex, icon: <BookOpen className="h-4 w-4" /> },
    { id: 'compare', label: t.nav.compare, icon: <GitCompareArrows className="h-4 w-4" /> },
    { id: 'guides', label: t.nav.guides, icon: <BookMarked className="h-4 w-4" /> },
    { id: 'rules', label: t.nav.rules, icon: <ShieldCheck className="h-4 w-4" /> },
    { id: 'stats', label: t.nav.stats, icon: <BarChart3 className="h-4 w-4" /> },
    { id: 'settings', label: t.nav.settings, icon: <Settings className="h-4 w-4" /> },
  ];

  return (
    <BlindFlightProvider ruleset={activeRun?.ruleset}>
      <div className="min-h-screen bg-canvas text-ink flex flex-col">
        <TopBar
          runs={runs}
          activeRun={activeRun}
          games={games}
          packs={packs}
          presets={presets}
          nextLevelCap={nextCap}
          showNewModalExternal={showNewModal}
          onSetShowNewModalExternal={setShowNewModal}
          onSelectRun={setActiveId}
          onCreateRun={async (name, ver, gen, opts) => {
            const created = await api.createRun(name, ver, gen, opts?.ruleset, {
              packId: opts?.packId,
              isRandomized: opts?.isRandomized,
              freeTeamMode: opts?.freeTeamMode,
              houseRulesMarkdown: opts?.houseRulesMarkdown,
            });
            upsertRun(created);
          }}
          onUploadSave={handleUploadSave}
          onToggleBlindFlight={handleToggleBlindFlight}
        />

        {error && (
          <div className="mx-auto w-full max-w-7xl px-4 pt-3">
            <div className="flex items-center justify-between rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs text-rose-200">
              <span>{error}</span>
              <button type="button" onClick={() => setError(null)} className="underline cursor-pointer">
                {t.common.dismiss}
              </button>
            </div>
          </div>
        )}

        {!activeRun ? (
          <main className="mx-auto max-w-2xl px-4 py-16 text-center space-y-6">
            <div>
              <h2 className="text-2xl font-bold text-ink">Welcome to NuzTracker</h2>
              <p className="mt-2 text-sm text-ink-muted">
                Drop any Pokémon save file (Gen 3–9), connect your emulator over RAM sync, or pick from {packs.length || '49+'} official games &amp; ROM hacks.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-3">
              <button
                type="button"
                onClick={() => dropInputRef.current?.click()}
                className="inline-flex items-center gap-2 rounded-xl border border-dashed border-emerald-500/50 bg-emerald-500/10 px-6 py-4 text-sm font-medium text-emerald-400 hover:bg-emerald-500/20 transition cursor-pointer"
              >
                <Upload className="h-5 w-5" />
                Import Save File (.sav, .srm, .dsv, main)
              </button>
              <button
                type="button"
                onClick={() => setShowNewModal(true)}
                className="inline-flex items-center gap-2 rounded-xl bg-emerald-600 px-6 py-4 text-sm font-semibold text-white hover:bg-emerald-500 transition cursor-pointer"
              >
                {t.header.newRun}
              </button>
            </div>
            <input
              ref={dropInputRef}
              type="file"
              className="hidden"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void handleUploadSave(f, true);
                e.target.value = '';
              }}
            />
          </main>
        ) : (
          <div className="flex-1 flex flex-col lg:flex-row">
            <nav className="shell border-b lg:border-b-0 lg:border-r border-line bg-canvas lg:w-52 shrink-0">
              <div className="flex lg:flex-col gap-1 overflow-x-auto p-2 lg:p-3">
                {tabs.map((tb) => (
                  <button
                    key={tb.id}
                    type="button"
                    onClick={() => setTab(tb.id)}
                    className={`inline-flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium whitespace-nowrap transition cursor-pointer ${
                      tab === tb.id
                        ? 'bg-accent text-accent-ink shadow-sm'
                        : 'text-ink-muted hover:bg-hover hover:text-ink'
                    }`}
                  >
                    {tb.icon}
                    {tb.label}
                  </button>
                ))}
              </div>
            </nav>

            <div className="flex-1 min-w-0">
              <DiffBanner
                events={activeRun.diffEvents}
                encounters={activeRun.encounters}
                onResolve={async (eventId, action, cause, routeId, bossId) => {
                  const updated = await api.resolveDiffEvent(activeRun.id, eventId, action, cause, undefined, routeId, bossId);
                  upsertRun(updated);
                }}
              />

              <main className="mx-auto max-w-6xl px-4 py-6 lg:px-6">
                {tab === 'home' && (
                  <RunHomeView
                    runs={runs}
                    activeRun={activeRun}
                    packs={packs}
                    onSelectRun={setActiveId}
                    onOpenNewRun={() => setShowNewModal(true)}
                    onOpenTab={setTab}
                    onSetOutcome={async (runId, outcome) => {
                      const updated = await api.setOutcome(runId, outcome);
                      upsertRun(updated);
                    }}
                  />
                )}
                {tab === 'dashboard' && (
                  <PartyView
                    run={activeRun}
                    bundle={bundle}
                    nextLevelCap={nextCap}
                    onUpdatePokemon={async (pokemonId, status, deathCause) => {
                      const updated = await api.updatePokemon(activeRun.id, pokemonId, { status, deathCause });
                      upsertRun(updated);
                    }}
                    onSetMaxLives={async (maxLives) => {
                      const updated = await api.updateRun(activeRun.id, { ruleset: { ...activeRun.ruleset, maxLives } });
                      upsertRun(updated);
                    }}
                    onSetDeadOrder={async (order) => {
                      const updated = await api.setDeadOrder(activeRun.id, order);
                      upsertRun(updated);
                    }}
                    onSetBadges={async (badgesCount) => {
                      const updated = await api.setBadges(activeRun.id, badgesCount);
                      upsertRun(updated);
                    }}
                    onRefreshRun={upsertRun}
                  />
                )}
                {tab === 'encounters' && (
                  <EncountersView
                    run={activeRun}
                    bundle={bundle}
                    onUpdateEncounter={async (locId, status, notes) => {
                      const updated = await api.updateEncounter(activeRun.id, locId, status, notes);
                      upsertRun(updated);
                    }}
                    onAddCustomEncounter={async (locationName, status, notes) => {
                      const updated = await api.addCustomEncounter(activeRun.id, locationName, status, notes);
                      upsertRun(updated);
                    }}
                    onRefreshRun={upsertRun}
                  />
                )}
                {tab === 'box' && (
                  <BoxGraveyardView
                    run={activeRun}
                    bundle={bundle}
                    onUpdatePokemon={async (pokemonId, status, deathCause) => {
                      const updated = await api.updatePokemon(activeRun.id, pokemonId, { status, deathCause });
                      upsertRun(updated);
                    }}
                    onSetMaxLives={async (maxLives) => {
                      const updated = await api.updateRun(activeRun.id, { ruleset: { ...activeRun.ruleset, maxLives } });
                      upsertRun(updated);
                    }}
                    onSetDeadOrder={async (order) => {
                      const updated = await api.setDeadOrder(activeRun.id, order);
                      upsertRun(updated);
                    }}
                    onRefreshRun={upsertRun}
                  />
                )}
                {tab === 'battle' && <BattleCatchView run={activeRun} bundle={bundle} liveOpponent={liveOpponent} />}
                {tab === 'journey' && <JourneyView run={activeRun} bundle={bundle} onRefreshRun={upsertRun} />}
                {tab === 'tms' && <TmCompatView key={activeRun.id} run={activeRun} bundle={bundle} packs={packs} />}
                {tab === 'strategy' && (
                  <StrategyView
                    key={activeRun.id}
                    run={activeRun}
                    game={bundle?.game}
                    onSaveBossNotes={async (bossId, notes) => {
                      const updated = await api.setBossNotes(activeRun.id, bossId, notes);
                      setRuns((prev) => prev.map((run) => (run.id === updated.id ? updated : run)));
                    }}
                  />
                )}
                {tab === 'pokedex' && (
                  <PokedexView
                    gameVersion={activeRun.gameVersion}
                    defaultLevelUpOverride={activeRun.ruleset.levelUpVersionOverride}
                    defaultTmOverride={activeRun.ruleset.tmVersionOverride}
                  />
                )}
                {tab === 'compare' && <CompareView run={activeRun} />}
                {tab === 'guides' && <GuidesView run={activeRun} />}
                {tab === 'rules' && <RulesView run={activeRun} onRefreshRun={upsertRun} />}
                {tab === 'stats' && <StatsView run={activeRun} pack={packs.find((p) => p.id === activeRun.packId)} />}
                {tab === 'settings' && (
                  <SettingsView
                    run={activeRun}
                    packs={packs}
                    onUpdateRuleset={async (ruleset) => {
                      const updated = await api.updateRun(activeRun.id, { ruleset });
                      upsertRun(updated);
                    }}
                    onSetWatchPath={async (path) => {
                      const updated = await api.setWatchPath(activeRun.id, path);
                      upsertRun(updated);
                    }}
                    onImportJson={async (imported) => {
                      const created = await api.importJsonRun(imported);
                      upsertRun(created);
                    }}
                    onDeleteRun={async () => {
                      await api.deleteRun(activeRun.id);
                      setRuns((prev) => {
                        const next = prev.filter((r) => r.id !== activeRun.id);
                        setActiveId(next[0]?.id ?? null);
                        return next;
                      });
                    }}
                    onRefreshRun={upsertRun}
                    onReloadPacks={reloadMeta}
                  />
                )}
              </main>
            </div>
          </div>
        )}
      </div>
    </BlindFlightProvider>
  );
}

export function App() {
  const path = typeof window !== 'undefined' ? window.location.pathname : '';
  if (path.startsWith('/overlay/')) {
    const key = decodeURIComponent(path.slice('/overlay/'.length).split('/')[0] ?? '');
    return (
      <I18nProvider>
        <OverlayPage overlayKey={key} />
      </I18nProvider>
    );
  }

  return (
    <ThemeProvider>
      <I18nProvider>
        <AppInner />
      </I18nProvider>
    </ThemeProvider>
  );
}

export default App;
