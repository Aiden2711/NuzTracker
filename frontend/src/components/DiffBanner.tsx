import { useState } from 'react';
import { AlertTriangle, Award, Check, MapPin, Skull, X } from 'lucide-react';
import type { DiffEvent, RouteEncounter } from '../types';

interface DiffBannerProps {
  events: DiffEvent[];
  encounters?: RouteEncounter[];
  onResolve: (
    eventId: string,
    action: string,
    deathCause?: string,
    routeId?: number,
    bossId?: string,
  ) => Promise<void>;
}

export function DiffBanner({ events, encounters = [], onResolve }: DiffBannerProps) {
  const [causes, setCauses] = useState<Record<string, string>>({});
  const [selectedRoutes, setSelectedRoutes] = useState<Record<string, number>>({});
  const pending = events.filter((e) => !e.isResolved && e.requiresAction);

  if (pending.length === 0) return null;

  return (
    <div className="mx-auto max-w-7xl px-4 pt-4 space-y-2">
      {pending.map((ev) => {
        if (ev.eventType === 'RunWipeDetected') {
          return (
            <div
              key={ev.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-rose-500/50 bg-rose-500/15 px-4 py-3"
            >
              <div className="flex items-center gap-2.5 text-sm text-rose-100">
                <Skull className="h-4 w-4 text-rose-400 shrink-0" />
                <span>{ev.message}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void onResolve(ev.id, 'mark_run_lost')}
                  className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-3 py-1 text-xs font-medium text-white hover:bg-rose-500 cursor-pointer"
                >
                  <Skull className="h-3.5 w-3.5" />
                  Mark Run Lost
                </button>
                <button
                  type="button"
                  onClick={() => void onResolve(ev.id, 'ignore')}
                  aria-label="Ignore"
                  className="inline-flex items-center rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          );
        }

        if (ev.eventType === 'ProposeCatch') {
          const candidates = (ev.candidateRouteIds?.length
            ? encounters.filter((e) => ev.candidateRouteIds!.includes(e.locationId))
            : encounters.filter((e) => e.status === 'Pending'));
          const chosenRoute =
            selectedRoutes[ev.id] ?? ev.locationId ?? candidates[0]?.locationId;
          return (
            <div
              key={ev.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-4 py-3"
            >
              <div className="flex items-center gap-2.5 text-sm text-emerald-100">
                <MapPin className="h-4 w-4 text-emerald-400 shrink-0" />
                <span>{ev.message}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {candidates.length > 0 && (
                  <select
                    aria-label="Select catch route"
                    className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-100"
                    value={chosenRoute ?? ''}
                    onChange={(e) =>
                      setSelectedRoutes((prev) => ({ ...prev, [ev.id]: Number(e.target.value) }))
                    }
                  >
                    {candidates.map((c) => (
                      <option key={c.locationId} value={c.locationId}>
                        {c.locationName}
                      </option>
                    ))}
                  </select>
                )}
                <button
                  type="button"
                  disabled={chosenRoute === undefined}
                  onClick={() => void onResolve(ev.id, 'confirm_catch', undefined, chosenRoute)}
                  className="inline-flex items-center gap-1 rounded-md bg-emerald-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  Confirm Catch
                </button>
                <button
                  type="button"
                  onClick={() => void onResolve(ev.id, 'dismiss_sync')}
                  aria-label="Ignore"
                  className="inline-flex items-center rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          );
        }

        if (ev.eventType === 'ProposeBadge') {
          return (
            <div
              key={ev.id}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-sky-500/40 bg-sky-500/10 px-4 py-3"
            >
              <div className="flex items-center gap-2.5 text-sm text-sky-100">
                <Award className="h-4 w-4 text-amber-400 shrink-0" />
                <span>{ev.message}</span>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => void onResolve(ev.id, 'confirm_badge', undefined, undefined, ev.bossId ?? undefined)}
                  className="inline-flex items-center gap-1 rounded-md bg-sky-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-sky-500 cursor-pointer"
                >
                  <Check className="h-3.5 w-3.5" />
                  Mark Defeated
                </button>
                <button
                  type="button"
                  onClick={() => void onResolve(ev.id, 'dismiss_sync')}
                  aria-label="Ignore"
                  className="inline-flex items-center rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200 cursor-pointer"
                >
                  <X className="h-4 w-4" />
                </button>
              </div>
            </div>
          );
        }

        return (
          <div
            key={ev.id}
            className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3"
          >
            <div className="flex items-center gap-2.5 text-sm text-amber-100">
              <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0" />
              <span>{ev.message}</span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                type="text"
                placeholder="Cause of death (optional)"
                className="rounded-md border border-slate-700 bg-slate-900 px-2.5 py-1 text-xs text-slate-100"
                value={causes[ev.id] ?? ''}
                onChange={(e) => setCauses((prev) => ({ ...prev, [ev.id]: e.target.value }))}
              />
              <button
                type="button"
                onClick={() => void onResolve(ev.id, 'mark_dead', causes[ev.id])}
                className="inline-flex items-center gap-1 rounded-md bg-rose-600 px-2.5 py-1 text-xs font-medium text-white hover:bg-rose-500 cursor-pointer"
              >
                <Skull className="h-3.5 w-3.5" />
                Mark Dead
              </button>
              <button
                type="button"
                onClick={() => void onResolve(ev.id, 'mark_boxed')}
                className="inline-flex items-center gap-1 rounded-md bg-slate-700 px-2.5 py-1 text-xs font-medium text-slate-100 hover:bg-slate-600 cursor-pointer"
              >
                <Check className="h-3.5 w-3.5" />
                Boxed
              </button>
              <button
                type="button"
                onClick={() => void onResolve(ev.id, 'ignore')}
                aria-label="Ignore"
                className="inline-flex items-center rounded-md p-1 text-slate-400 hover:bg-slate-800 hover:text-slate-200 cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}
