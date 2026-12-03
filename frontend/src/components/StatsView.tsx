import { useEffect, useState } from 'react';
import { Award, CheckCircle2, Clock, Percent, Skull, Trophy } from 'lucide-react';
import { api } from '../api';
import { locName, useI18n } from '../lib/i18n';
import type { LsGamePackSummary, Run, RunStatsResponse } from '../types';
import { PokemonSprite } from './PokemonSprite';

interface StatsViewProps {
  run: Run;
  pack?: LsGamePackSummary;
}

export function StatsView({ run, pack }: StatsViewProps) {
  const { lang, t } = useI18n();
  const [stats, setStats] = useState<RunStatsResponse | null>(null);
  const [query, setQuery] = useState('');

  useEffect(() => {
    let active = true;
    void api
      .getStats(run.id)
      .then((res) => {
        if (active) setStats(res);
      })
      .catch(() => {
        if (active) setStats(null);
      });
    return () => {
      active = false;
    };
  }, [run.id, run.updatedAt]);

  if (!stats) {
    return <div className="p-8 text-center text-sm text-ink-muted">{t.common.loading}</div>;
  }

  const timeline = stats.timeline.filter((ev) =>
    !query.trim() || ev.message.toLowerCase().includes(query.trim().toLowerCase()),
  );

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-bold text-ink">{t.stats.title}</h2>
        <span
          className={`rounded-full px-3 py-1 text-xs font-bold uppercase ${
            stats.outcome === 'Won'
              ? 'bg-amber-500/20 text-amber-300 border border-amber-500/40'
              : stats.outcome === 'Lost'
                ? 'bg-rose-500/20 text-rose-300 border border-rose-500/40'
                : 'bg-emerald-500/15 text-emerald-300 border border-emerald-500/30'
          }`}
        >
          {stats.outcome}
        </span>
      </div>

      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className="rounded-xl border border-line bg-panel p-4">
          <div className="text-xs text-ink-muted">{t.stats.caught}</div>
          <div className="mt-1 text-2xl font-bold text-emerald-400 tabular-nums">{stats.caught}</div>
        </div>
        <div className="rounded-xl border border-line bg-panel p-4">
          <div className="text-xs text-ink-muted">{t.stats.missed}</div>
          <div className="mt-1 text-2xl font-bold text-amber-300 tabular-nums">{stats.missed}</div>
        </div>
        <div className="rounded-xl border border-line bg-panel p-4">
          <div className="text-xs text-ink-muted flex items-center gap-1">
            <Skull className="h-3.5 w-3.5 text-rose-400" /> {t.stats.deaths}
          </div>
          <div className="mt-1 text-2xl font-bold text-rose-400 tabular-nums">{stats.deaths}</div>
        </div>
        <div className="rounded-xl border border-line bg-panel p-4">
          <div className="text-xs text-ink-muted flex items-center gap-1">
            <Percent className="h-3.5 w-3.5 text-sky-400" /> {t.stats.catchRate}
          </div>
          <div className="mt-1 text-2xl font-bold text-sky-400 tabular-nums">{stats.catchRate}%</div>
        </div>
      </div>

      {/* Boss Segment Breakdown */}
      <section className="rounded-2xl border border-line bg-panel p-4 space-y-3">
        <h3 className="text-sm font-semibold text-ink">{t.stats.segments}</h3>
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="border-b border-line text-left text-ink-subtle">
                <th className="py-2 pr-3">Segment</th>
                <th className="py-2 px-3">Cap</th>
                <th className="py-2 px-3 text-emerald-400">{t.stats.caught}</th>
                <th className="py-2 px-3 text-amber-300">{t.stats.missed}</th>
                <th className="py-2 px-3 text-rose-400">{t.stats.deaths}</th>
                <th className="py-2 pl-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-line">
              {stats.segments.map((seg) => (
                <tr key={seg.key}>
                  <td className="py-2 pr-3 font-medium text-ink">{locName(seg.names, lang, seg.key)}</td>
                  <td className="py-2 px-3 tabular-nums text-ink-muted">{seg.levelCap ? `Lv.${seg.levelCap}` : '—'}</td>
                  <td className="py-2 px-3 tabular-nums text-emerald-400">{seg.caught}</td>
                  <td className="py-2 px-3 tabular-nums text-amber-300">{seg.missed}</td>
                  <td className="py-2 px-3 tabular-nums text-rose-400">{seg.deaths}</td>
                  <td className="py-2 pl-3 text-ink-subtle">
                    {seg.defeatedAt ? new Date(seg.defeatedAt).toLocaleDateString() : 'Open'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Hall of Fame / Defeated Bosses Team Snapshots */}
      <section className="rounded-2xl border border-line bg-panel p-4 space-y-3">
        <h3 className="text-sm font-semibold text-ink flex items-center gap-2">
          <Trophy className="h-4 w-4 text-amber-400" />
          {t.stats.hallOfFame}
        </h3>
        {stats.hallOfFame.length === 0 ? (
          <p className="text-xs text-ink-muted">Defeat bosses in Journey view to capture party snapshots.</p>
        ) : (
          <div className="space-y-3">
            {stats.hallOfFame.map((rec) => (
              <div key={rec.bossId} className="rounded-xl border border-line bg-sunken p-3 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                  <span className="font-semibold text-ink flex items-center gap-1.5">
                    <Award className="h-3.5 w-3.5 text-amber-400" />
                    {rec.name}
                    {rec.levelCap ? ` (Cap Lv.${rec.levelCap})` : ''}
                  </span>
                  <span className="text-ink-subtle">{new Date(rec.defeatedAt).toLocaleString()}</span>
                </div>
                <div className="flex flex-wrap gap-2">
                  {rec.teamSnapshot.map((mon, idx) => (
                    <div key={`${rec.bossId}-${idx}`} className="flex items-center gap-1.5 rounded-lg border border-line bg-panel px-2 py-1 text-xs">
                      <PokemonSprite
                        speciesId={mon.speciesId}
                        bodySpeciesId={mon.fusionBodySpeciesId}
                        packId={run.packId}
                        spriteSet={pack?.spriteSet}
                        isShiny={mon.isShiny}
                        alt={mon.speciesName}
                        className="h-8 w-8 object-contain"
                      />
                      <div>
                        <div className="font-medium text-ink">{mon.nickname || mon.speciesName}</div>
                        <div className="text-[10px] text-ink-subtle tabular-nums">Lv.{mon.level}</div>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Full Timeline */}
      <section className="rounded-2xl border border-line bg-panel p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h3 className="text-sm font-semibold text-ink flex items-center gap-2">
            <Clock className="h-4 w-4 text-sky-400" />
            {t.stats.timeline}
          </h3>
          <input
            type="text"
            placeholder={t.common.search}
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="rounded-lg border border-line bg-sunken px-3 py-1.5 text-xs text-ink"
          />
        </div>
        <div className="space-y-1.5 max-h-96 overflow-y-auto pr-1">
          {timeline.map((ev) => (
            <div key={ev.id} className="flex items-start justify-between gap-3 rounded-lg border border-line bg-sunken px-3 py-2 text-xs">
              <div className="flex items-start gap-2">
                <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0 mt-0.5" />
                <span className="text-ink">{ev.message}</span>
              </div>
              <span className="shrink-0 text-[10px] text-ink-subtle">{new Date(ev.createdAt).toLocaleString()}</span>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
