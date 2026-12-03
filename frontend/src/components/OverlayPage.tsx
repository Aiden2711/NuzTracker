import { useEffect, useState } from 'react';
import { Award, Heart, Skull, Trophy } from 'lucide-react';
import { api, subscribeOverlayEvents } from '../api';
import { typeChipStyle } from '../lib/i18n';
import { parseOverlayView } from '../lib/overlay';
import type { OverlayPayload } from '../types';
import { PokemonSprite } from './PokemonSprite';

export function OverlayPage({ overlayKey }: { overlayKey: string }) {
  const [data, setData] = useState<OverlayPayload | null>(null);
  const [error, setError] = useState<string | null>(null);
  const view = parseOverlayView(new URLSearchParams(typeof window !== 'undefined' ? window.location.search : ''));

  useEffect(() => {
    document.documentElement.classList.add('overlay-transparent');
    return () => document.documentElement.classList.remove('overlay-transparent');
  }, []);

  useEffect(() => {
    let active = true;
    void api
      .getOverlay(overlayKey)
      .then((d) => {
        if (active) setData(d);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Overlay not found');
      });

    const unsub = subscribeOverlayEvents(
      overlayKey,
      (d) => {
        if (active) {
          setData(d);
          setError(null);
        }
      },
      () => {},
    );
    return () => {
      active = false;
      unsub();
    };
  }, [overlayKey]);

  if (error) {
    return (
      <div className="p-4 font-sans text-sm text-rose-300 drop-shadow">
        Overlay unavailable ({error})
      </div>
    );
  }
  if (!data) return null;

  const isCol = view.layout === 'column';
  const show = (w: typeof view.widgets[number]) => view.widgets.includes(w);

  return (
    <div
      className="inline-flex p-3 select-none"
      style={{ transform: `scale(${view.scale})`, transformOrigin: 'top left', background: 'transparent' }}
    >
      <div className={`flex ${isCol ? 'flex-col items-start' : 'flex-row flex-wrap items-center'} gap-3`}>
        {show('attempt') && (data.attempt != null || data.best != null || data.outcome !== 'Active') && (
          <div className="rounded-xl border border-white/15 bg-black/75 px-3 py-2 text-white backdrop-blur-md shadow-lg">
            <div className="text-[11px] font-semibold uppercase tracking-wider text-emerald-300 flex items-center gap-1.5">
              {data.outcome === 'Won' && <Trophy className="h-3.5 w-3.5 text-amber-300" />}
              {data.outcome === 'Lost' && <Skull className="h-3.5 w-3.5 text-rose-400" />}
              <span>{data.name}</span>
            </div>
            {(data.attempt != null || data.best != null) && (
              <div className="text-sm font-bold tabular-nums">
                {data.attempt != null ? `Run ${data.attempt}` : ''}
                {data.attempt != null && data.best != null ? ' / ' : ''}
                {data.best != null ? `Best ${data.best}` : ''}
              </div>
            )}
          </div>
        )}

        {show('team') && (
          <div className={`flex ${isCol ? 'flex-col' : 'flex-row'} gap-2`}>
            {data.team.map((mon) => (
              <div
                key={mon.id}
                className="flex items-center gap-2 rounded-xl border border-white/15 bg-black/75 px-2.5 py-1.5 text-white backdrop-blur-md shadow-lg min-w-[140px]"
              >
                <PokemonSprite
                  speciesId={mon.speciesId}
                  bodySpeciesId={mon.fusionBodySpeciesId}
                  packId={data.packId}
                  spriteSet={data.spriteSet}
                  isShiny={mon.isShiny}
                  alt={mon.speciesName}
                  className="h-12 w-12 object-contain shrink-0"
                />
                <div className="min-w-0">
                  <div className="truncate text-xs font-bold leading-tight">
                    {mon.nickname || mon.speciesName}
                  </div>
                  <div className="text-[10px] text-white/75 tabular-nums">
                    Lv.{mon.level} {mon.maxHp > 0 ? `• ${mon.currentHp}/${mon.maxHp}` : ''}
                  </div>
                  <div className="mt-1 flex gap-1">
                    {mon.types.slice(0, 2).map((tp) => (
                      <span
                        key={tp}
                        style={typeChipStyle(tp)}
                        className="rounded px-1 py-0.2 text-[9px] font-bold uppercase"
                      >
                        {tp}
                      </span>
                    ))}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {show('badges') && (
          <div className="rounded-xl border border-white/15 bg-black/75 px-3 py-2 text-white backdrop-blur-md shadow-lg flex items-center gap-2">
            <Award className="h-4 w-4 text-amber-300 shrink-0" />
            <span className="text-xs font-bold tabular-nums">
              {data.badgesCount} / {Math.max(8, data.badges.length || 8)}
            </span>
          </div>
        )}

        {show('counters') && (
          <div className="rounded-xl border border-white/15 bg-black/75 px-3 py-2 text-white backdrop-blur-md shadow-lg flex items-center gap-3 text-xs font-semibold tabular-nums">
            <span className="text-emerald-300">Caught {data.counters.caught}</span>
            <span className="text-rose-300 flex items-center gap-1">
              <Skull className="h-3.5 w-3.5" /> {data.counters.dead}
            </span>
            {data.counters.remainingLives != null && (
              <span className="text-amber-200 flex items-center gap-1">
                <Heart className="h-3.5 w-3.5 fill-rose-400 text-rose-400" />
                {data.counters.remainingLives}/{data.counters.maxLives}
              </span>
            )}
          </div>
        )}

        {show('graveyard') && data.graveyard.length > 0 && (
          <div className="rounded-xl border border-rose-500/30 bg-black/75 px-2.5 py-1.5 text-white backdrop-blur-md shadow-lg flex items-center gap-1.5">
            <Skull className="h-3.5 w-3.5 text-rose-400 shrink-0" />
            <div className="flex items-center -space-x-1">
              {data.graveyard.slice(0, 8).map((dead) => (
                <PokemonSprite
                  key={dead.id}
                  speciesId={dead.speciesId}
                  bodySpeciesId={dead.fusionBodySpeciesId}
                  packId={data.packId}
                  spriteSet={data.spriteSet}
                  alt={dead.speciesName}
                  className="h-8 w-8 object-contain grayscale opacity-80"
                />
              ))}
              {data.graveyard.length > 8 && (
                <span className="pl-2 text-[11px] font-bold text-rose-300">+{data.graveyard.length - 8}</span>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
