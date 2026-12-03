import { useState } from 'react';
import { Check, Copy, ExternalLink, RefreshCw, Tv } from 'lucide-react';
import { api } from '../api';
import { useI18n } from '../lib/i18n';
import { OVERLAY_LAYOUTS, OVERLAY_WIDGETS, overlayQuery, type OverlayLayout, type OverlayWidget } from '../lib/overlay';
import type { Run } from '../types';

interface StreamOverlaySettingsProps {
  run: Run;
  onRefreshRun: (updated: Run) => void;
}

export function StreamOverlaySettings({ run, onRefreshRun }: StreamOverlaySettingsProps) {
  const { t } = useI18n();
  const [widgets, setWidgets] = useState<OverlayWidget[]>([...OVERLAY_WIDGETS]);
  const [layout, setLayout] = useState<OverlayLayout>('row');
  const [scalePct, setScalePct] = useState(100);
  const [attempt, setAttempt] = useState<string>(run.overlay?.attempt != null ? String(run.overlay.attempt) : '');
  const [best, setBest] = useState<string>(run.overlay?.best != null ? String(run.overlay.best) : '');
  const [copied, setCopied] = useState(false);

  const toggleWidget = (w: OverlayWidget) => {
    setWidgets((prev) => (prev.includes(w) ? (prev.length > 1 ? prev.filter((x) => x !== w) : prev) : [...prev, w]));
  };

  const query = overlayQuery({ widgets, layout, scale: scalePct / 100 });
  const overlayUrl =
    run.overlayKey && typeof window !== 'undefined'
      ? `${window.location.origin}/overlay/${run.overlayKey}${query}`
      : '';

  return (
    <section className="rounded-xl border border-line bg-panel p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-semibold uppercase tracking-wider text-ink flex items-center gap-2">
          <Tv className="h-4 w-4 text-sky-400" />
          {t.settings.overlay}
        </h3>
        <button
          type="button"
          onClick={async () => {
            const res = await api.generateOverlayKey(run.id);
            onRefreshRun({ ...run, overlayKey: res.overlayKey });
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-sky-500/40 bg-sky-500/15 px-3 py-1.5 text-xs font-medium text-sky-300 hover:bg-sky-500/25 cursor-pointer"
        >
          <RefreshCw className="h-3.5 w-3.5" />
          {run.overlayKey ? 'Rotate Key' : 'Generate OBS Key'}
        </button>
      </div>

      <p className="text-xs text-ink-muted">
        Add as a Browser Source in OBS Studio with a transparent background. Updates live via Server-Sent Events with no file paths or secrets exposed.
      </p>

      <div className="grid gap-3 sm:grid-cols-3 text-xs">
        <div>
          <label className="block text-ink-muted mb-1">Attempt # (Run N)</label>
          <input
            type="number"
            min={0}
            max={9999}
            value={attempt}
            onChange={(e) => setAttempt(e.target.value)}
            className="w-full rounded-lg border border-line bg-sunken px-3 py-1.5 text-ink"
          />
        </div>
        <div>
          <label className="block text-ink-muted mb-1">Best Result # (Best N)</label>
          <input
            type="number"
            min={0}
            max={9999}
            value={best}
            onChange={(e) => setBest(e.target.value)}
            className="w-full rounded-lg border border-line bg-sunken px-3 py-1.5 text-ink"
          />
        </div>
        <div className="flex items-end">
          <button
            type="button"
            onClick={async () => {
              const updated = await api.saveOverlaySettings(run.id, {
                attempt: attempt ? Number(attempt) : null,
                best: best ? Number(best) : null,
              });
              onRefreshRun(updated);
            }}
            className="w-full rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500 cursor-pointer"
          >
            Save Attempt Counters
          </button>
        </div>
      </div>

      <div className="space-y-2 text-xs">
        <div className="font-medium text-ink-muted">Visible Widgets</div>
        <div className="flex flex-wrap gap-2">
          {OVERLAY_WIDGETS.map((w) => (
            <button
              key={w}
              type="button"
              onClick={() => toggleWidget(w)}
              className={`rounded-lg border px-2.5 py-1 capitalize cursor-pointer ${
                widgets.includes(w)
                  ? 'border-emerald-500 bg-emerald-500/20 text-emerald-300'
                  : 'border-line bg-sunken text-ink-muted'
              }`}
            >
              {w}
            </button>
          ))}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-4 text-xs">
        <div className="flex items-center gap-2">
          <span className="text-ink-muted">Layout:</span>
          {OVERLAY_LAYOUTS.map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setLayout(l)}
              className={`rounded border px-2.5 py-1 capitalize cursor-pointer ${
                layout === l ? 'border-sky-500 bg-sky-500/20 text-sky-300' : 'border-line bg-sunken text-ink-muted'
              }`}
            >
              {l}
            </button>
          ))}
        </div>
        <div className="flex items-center gap-2">
          <span className="text-ink-muted">Scale: {scalePct}%</span>
          <input
            type="range"
            min={50}
            max={250}
            step={10}
            value={scalePct}
            onChange={(e) => setScalePct(Number(e.target.value))}
            className="accent-sky-500"
          />
        </div>
      </div>

      {overlayUrl && (
        <div className="flex flex-wrap items-center gap-2 rounded-xl border border-line bg-sunken p-2.5 text-xs">
          <input
            type="text"
            readOnly
            value={overlayUrl}
            className="flex-1 min-w-[200px] bg-transparent font-mono text-[11px] text-ink outline-none"
          />
          <button
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(overlayUrl);
              setCopied(true);
              setTimeout(() => setCopied(false), 1500);
            }}
            className="inline-flex items-center gap-1 rounded-lg border border-line bg-panel px-2.5 py-1 text-ink hover:bg-hover cursor-pointer"
          >
            {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
            {copied ? t.common.copied : t.common.copy}
          </button>
          <a
            href={overlayUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1 rounded-lg border border-line bg-panel px-2.5 py-1 text-sky-400 hover:bg-hover"
          >
            <ExternalLink className="h-3.5 w-3.5" /> Open
          </a>
        </div>
      )}
    </section>
  );
}
