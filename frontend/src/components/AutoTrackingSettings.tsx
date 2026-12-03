import { useEffect, useState } from 'react';
import { CheckCircle2, Download, Radio, RefreshCw, Terminal, Wifi, WifiOff } from 'lucide-react';
import { api } from '../api';
import { useI18n } from '../lib/i18n';
import type { Run, SyncMode, SyncPolicy, SyncStatusDto, SyncTestResult } from '../types';

interface AutoTrackingSettingsProps {
  run: Run;
  onRefreshRun: (updated: Run) => void;
}

export function AutoTrackingSettings({ run, onRefreshRun }: AutoTrackingSettingsProps) {
  const { t } = useI18n();
  const cfg = run.syncConfig ?? {
    enabled: false,
    mode: 'none' as const,
    host: '127.0.0.1',
    port: 55355,
    pairCode: null,
    policy: { catches: 'auto', badges: 'auto', deaths: 'propose' } as SyncPolicy,
    lastTakenNicknames: {},
    dismissedSyncKeys: [],
  };

  const [mode, setMode] = useState<'none' | 'retroarch' | 'lua'>(cfg.mode);
  const [host, setHost] = useState(cfg.host);
  const [port, setPort] = useState(cfg.port || (cfg.mode === 'lua' ? 55356 : 55355));
  const [policy, setPolicy] = useState<SyncPolicy>(cfg.policy);
  const [status, setStatus] = useState<SyncStatusDto | null>(null);
  const [testResult, setTestResult] = useState<SyncTestResult | null>(null);
  const [testing, setTesting] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    setMode(cfg.mode);
    setHost(cfg.host);
    setPort(cfg.port);
    setPolicy(cfg.policy);
  }, [run.id, cfg.mode, cfg.host, cfg.port, cfg.policy]);

  useEffect(() => {
    let active = true;
    const poll = () => {
      void api.getSyncStatus(run.id).then((s) => { if (active) setStatus(s); }).catch(() => {});
    };
    poll();
    const timer = setInterval(poll, 4000);
    return () => {
      active = false;
      clearInterval(timer);
    };
  }, [run.id]);

  const save = async (nextMode = mode, nextPort = port) => {
    setSaving(true);
    try {
      const updated = await api.saveSyncConfig(run.id, {
        enabled: nextMode !== 'none',
        mode: nextMode,
        host,
        port: nextPort,
        policy,
      });
      onRefreshRun(updated);
      setStatus(await api.getSyncStatus(run.id));
    } finally {
      setSaving(false);
    }
  };

  const runTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      const res = await api.testSyncConnection(run.id, {
        mode,
        host,
        port,
        pairCode: run.syncConfig?.pairCode ?? undefined,
      });
      setTestResult(res);
    } catch (err) {
      setTestResult({ ok: false, error: err instanceof Error ? err.message : 'Test failed' });
    } finally {
      setTesting(false);
    }
  };

  const renderPolicySelect = (key: keyof SyncPolicy, label: string) => (
    <div>
      <label className="block text-[11px] text-ink-muted mb-1">{label}</label>
      <select
        value={policy[key]}
        onChange={(e) => setPolicy({ ...policy, [key]: e.target.value as SyncMode })}
        className="w-full rounded-lg border border-line bg-sunken px-2.5 py-1.5 text-xs text-ink"
      >
        <option value="auto">Auto-apply</option>
        <option value="propose">Propose in banner</option>
        <option value="off">Off</option>
      </select>
    </div>
  );

  return (
    <section className="rounded-xl border border-line bg-panel p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-ink flex items-center gap-2">
          <Radio className="h-4 w-4 text-emerald-400" />
          {t.settings.autoTracking}
        </h3>
        {status && (
          <span
            className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-[11px] font-medium ${
              status.connected
                ? 'border-emerald-500/40 bg-emerald-500/15 text-emerald-300'
                : 'border-line bg-sunken text-ink-muted'
            }`}
          >
            {status.connected ? <Wifi className="h-3 w-3" /> : <WifiOff className="h-3 w-3" />}
            {status.connected
              ? `Connected${status.gameLabel ? ` (${status.gameLabel})` : ''}`
              : status.lastError || 'Disconnected'}
          </span>
        )}
      </div>

      <p className="text-xs text-ink-muted">
        Live RAM profiles cover Ruby, Sapphire, Emerald, FireRed, LeafGreen, Diamond, Pearl, Platinum, HeartGold and SoulSilver.
        Use RetroArch Network Commands with a core that exposes readable game memory, or the Lua scripts for mGBA, BizHawk or DeSmuME.
        For standalone melonDS, Azahar, Citra and Switch emulators, use the Save Watcher with a compatible in-game save.
      </p>

      <div className="flex flex-wrap gap-2 text-xs">
        {(['none', 'retroarch', 'lua'] as const).map((m) => (
          <button
            key={m}
            type="button"
            onClick={() => {
              const defPort = m === 'lua' ? 55356 : 55355;
              setMode(m);
              setPort(defPort);
            }}
            className={`rounded-lg border px-3 py-1.5 font-medium cursor-pointer ${
              mode === m ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300' : 'border-line bg-sunken text-ink-muted'
            }`}
          >
            {m === 'none' ? 'Disabled' : m === 'retroarch' ? 'RetroArch UDP (55355)' : 'Lua Script Bridge (mGBA / BizHawk / DeSmuME)'}
          </button>
        ))}
      </div>

      {mode !== 'none' && (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-3 text-xs">
            <div>
              <label className="block text-ink-muted mb-1">Host IP / Tailscale IP</label>
              <input
                type="text"
                value={host}
                onChange={(e) => setHost(e.target.value)}
                className="w-full rounded-lg border border-line bg-sunken px-3 py-1.5 text-ink"
              />
            </div>
            <div>
              <label className="block text-ink-muted mb-1">Port</label>
              <input
                type="number"
                min={1}
                max={65535}
                value={port}
                onChange={(e) => setPort(Number(e.target.value))}
                className="w-full rounded-lg border border-line bg-sunken px-3 py-1.5 text-ink"
              />
            </div>
            {mode === 'lua' && (
              <div>
                <label className="block text-ink-muted mb-1">Pair Code</label>
                <div className="flex gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={run.syncConfig?.pairCode ?? 'Save first'}
                    className="flex-1 rounded-lg border border-line bg-canvas px-2.5 py-1.5 font-mono text-ink"
                  />
                  <button
                    type="button"
                    title="Regenerate code"
                    onClick={async () => onRefreshRun(await api.regeneratePairCode(run.id))}
                    className="rounded-lg border border-line bg-sunken px-2 text-ink-muted hover:text-ink cursor-pointer"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            {renderPolicySelect('catches', 'Catches & Evolutions')}
            {renderPolicySelect('badges', 'Badges & Level Caps')}
            {renderPolicySelect('deaths', 'Zero-HP Faints')}
          </div>

          {mode === 'lua' && (
            <div className="rounded-xl border border-line bg-sunken p-3 space-y-2 text-xs">
              <div className="font-semibold text-ink flex items-center gap-1.5">
                <Terminal className="h-3.5 w-3.5 text-emerald-400" />
                Download Pre-Configured Scripts
              </div>
              <div className="flex flex-wrap gap-2">
                {(
                  [
                    ['mgba', 'lockstep-mgba.lua'],
                    ['bizhawk', 'lockstep-bizhawk.lua'],
                    ['bizhawk-bat', 'lockstep-bizhawk-start.bat'],
                    ['desmume', 'lockstep-desmume.lua'],
                  ] as const
                ).map(([target, label]) => (
                  <a
                    key={target}
                    href={api.syncScriptUrl(run.id, target, host, port)}
                    download={label}
                    className="inline-flex items-center gap-1 rounded-lg border border-line bg-panel px-2.5 py-1.5 text-ink hover:bg-hover"
                  >
                    <Download className="h-3 w-3 text-emerald-400" />
                    {label}
                  </a>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={saving}
          onClick={() => void save()}
          className="inline-flex items-center gap-1.5 rounded-lg bg-emerald-600 px-3.5 py-2 text-xs font-semibold text-white hover:bg-emerald-500 cursor-pointer"
        >
          {t.common.save}
        </button>
        {mode !== 'none' && (
          <button
            type="button"
            disabled={testing}
            onClick={() => void runTest()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-sunken px-3 py-2 text-xs text-ink hover:bg-hover cursor-pointer"
          >
            {testing ? 'Testing…' : 'Test Connection'}
          </button>
        )}
      </div>

      {testResult && (
        <div
          className={`rounded-lg border px-3 py-2 text-xs flex items-center gap-2 ${
            testResult.ok
              ? 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300'
              : 'border-rose-500/40 bg-rose-500/10 text-rose-300'
          }`}
        >
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" />
          <span>
            {testResult.ok
              ? `Connected! ${testResult.status ?? ''} ${testResult.gameLabel ? `• ${testResult.gameLabel}` : ''}`
              : testResult.error}
          </span>
        </div>
      )}
    </section>
  );
}
