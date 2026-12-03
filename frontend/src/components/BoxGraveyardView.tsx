import { useState } from 'react';
import { Plus, Skull, Sparkles } from 'lucide-react';
import { api } from '../api';
import { locName, useI18n } from '../lib/i18n';
import type { PokemonStatus, ReferenceBundle, Run, TrackedPokemon } from '../types';
import { FuseModal } from './FuseModal';
import { LifeCounterBar } from './LifeCounterBar';
import { PokemonInspectorModal } from './PartyView';
import { PokemonSprite } from './PokemonSprite';

interface BoxGraveyardViewProps {
  run: Run;
  bundle?: ReferenceBundle | null;
  onUpdatePokemon: (pokemonId: string, status: PokemonStatus, deathCause?: string) => Promise<void>;
  onSetMaxLives: (maxLives: number | null) => Promise<void>;
  onSetDeadOrder: (order: string[]) => Promise<void>;
  onRefreshRun?: (updated: Run) => void;
}

export function BoxGraveyardView({
  run,
  bundle,
  onUpdatePokemon,
  onSetMaxLives,
  onSetDeadOrder,
  onRefreshRun,
}: BoxGraveyardViewProps) {
  const { lang, t } = useI18n();
  const [tab, setTab] = useState<'box' | 'graveyard'>('box');
  const [selected, setSelected] = useState<TrackedPokemon | null>(null);
  const [showAdd, setShowAdd] = useState(false);
  const [addSpeciesId, setAddSpeciesId] = useState<number>(bundle?.pokemon[0]?.id ?? 1);
  const [addBodyId, setAddBodyId] = useState<number | ''>('');
  const [addNick, setAddNick] = useState('');
  const [addLevel, setAddLevel] = useState(5);
  const [addStatus, setAddStatus] = useState<PokemonStatus>('Boxed');
  const [fuseTargetId, setFuseTargetId] = useState<string | null>(null);

  const boxed = run.pokemon.filter((p) => p.status === 'Boxed');
  const dead = run.pokemon.filter((p) => p.status === 'Dead');
  const living = run.pokemon.filter((p) => p.status === 'Party' || p.status === 'Boxed');
  const canFuse = Boolean(bundle?.game.fusion || run.ruleset.fuseEverything);
  const spriteSet = bundle?.game.spriteSet;

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => setTab('box')}
            className={`rounded-lg px-4 py-2 text-xs font-medium cursor-pointer ${
              tab === 'box' ? 'bg-emerald-600 text-white' : 'bg-sunken text-ink-muted hover:bg-hover'
            }`}
          >
            PC Box ({boxed.length})
          </button>
          <button
            type="button"
            onClick={() => setTab('graveyard')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-4 py-2 text-xs font-medium cursor-pointer ${
              tab === 'graveyard' ? 'bg-rose-600 text-white' : 'bg-sunken text-ink-muted hover:bg-hover'
            }`}
          >
            <Skull className="h-3.5 w-3.5" />
            Graveyard ({dead.length})
          </button>
        </div>

        <div className="flex gap-2">
          {canFuse && onRefreshRun && living.filter((p) => !p.fusionBodySpeciesId).length >= 2 && (
            <button
              type="button"
              onClick={() => setFuseTargetId(living.find((p) => !p.fusionBodySpeciesId)?.id ?? null)}
              className="inline-flex items-center gap-1 rounded-lg border border-emerald-500/40 bg-emerald-500/15 px-3 py-1.5 text-xs font-medium text-emerald-300 hover:bg-emerald-500/25 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" /> {t.fusion.fuseBtn}
            </button>
          )}
          {onRefreshRun && bundle && (
            <button
              type="button"
              onClick={() => setShowAdd((v) => !v)}
              className="inline-flex items-center gap-1 rounded-lg border border-line bg-panel px-3 py-1.5 text-xs font-medium text-ink hover:bg-hover cursor-pointer"
            >
              <Plus className="h-3.5 w-3.5 text-emerald-400" /> Add Pokémon
            </button>
          )}
        </div>
      </div>

      {showAdd && bundle && onRefreshRun && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            const updated = await api.addManualPokemon(run.id, {
              speciesId: addSpeciesId,
              fusionBodySpeciesId: addBodyId === '' ? null : Number(addBodyId),
              nickname: addNick.trim() || undefined,
              level: addLevel,
              status: addStatus,
            });
            onRefreshRun(updated);
            setAddNick('');
            setShowAdd(false);
          }}
          className="rounded-xl border border-line bg-panel p-4 grid gap-3 sm:grid-cols-5 items-end text-xs"
        >
          <div>
            <label className="block text-ink-muted mb-1">Species</label>
            <select
              value={addSpeciesId}
              onChange={(e) => setAddSpeciesId(Number(e.target.value))}
              className="w-full rounded-lg border border-line bg-sunken px-2 py-1.5 text-ink"
            >
              {bundle.pokemon.map((p) => (
                <option key={p.id} value={p.id}>
                  #{p.id} {locName(p.names, lang)}
                </option>
              ))}
            </select>
          </div>
          {canFuse && (
            <div>
              <label className="block text-ink-muted mb-1">Fusion Body (optional)</label>
              <select
                value={addBodyId}
                onChange={(e) => setAddBodyId(e.target.value ? Number(e.target.value) : '')}
                className="w-full rounded-lg border border-line bg-sunken px-2 py-1.5 text-ink"
              >
                <option value="">None (Unfused)</option>
                {bundle.pokemon.map((p) => (
                  <option key={p.id} value={p.id}>
                    #{p.id} {locName(p.names, lang)}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div>
            <label className="block text-ink-muted mb-1">Nickname</label>
            <input
              type="text"
              value={addNick}
              onChange={(e) => setAddNick(e.target.value)}
              className="w-full rounded-lg border border-line bg-sunken px-2.5 py-1.5 text-ink"
            />
          </div>
          <div className="flex gap-2">
            <div className="w-16">
              <label className="block text-ink-muted mb-1">Lv.</label>
              <input
                type="number"
                min={1}
                max={100}
                value={addLevel}
                onChange={(e) => setAddLevel(Number(e.target.value))}
                className="w-full rounded-lg border border-line bg-sunken px-2 py-1.5 text-ink"
              />
            </div>
            <div className="flex-1">
              <label className="block text-ink-muted mb-1">Slot</label>
              <select
                value={addStatus}
                onChange={(e) => setAddStatus(e.target.value as PokemonStatus)}
                className="w-full rounded-lg border border-line bg-sunken px-2 py-1.5 text-ink"
              >
                <option value="Boxed">Box</option>
                <option value="Party">Party</option>
              </select>
            </div>
          </div>
          <button
            type="submit"
            className="rounded-lg bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500 cursor-pointer"
          >
            {t.common.add}
          </button>
        </form>
      )}

      {tab === 'box' ? (
        boxed.length === 0 ? (
          <EmptyState text="No Pokémon in PC Boxes." />
        ) : (
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-4 md:grid-cols-6">
            {boxed.map((mon) => (
              <button
                key={mon.id}
                type="button"
                onClick={() => setSelected(mon)}
                className="flex flex-col items-center rounded-xl border border-line bg-panel p-3 hover:border-line-strong cursor-pointer"
              >
                <PokemonSprite
                  speciesId={mon.speciesId}
                  bodySpeciesId={mon.fusionBodySpeciesId}
                  packId={run.packId}
                  spriteSet={spriteSet}
                  isShiny={mon.isShiny}
                  alt={mon.speciesName}
                  className="h-14 w-14 object-contain"
                />
                <div className="mt-1 flex items-center gap-1 text-xs font-medium text-ink truncate max-w-full">
                  {mon.nickname || mon.speciesName}
                  {mon.isShiny && <Sparkles className="h-3 w-3 text-amber-400 shrink-0" />}
                </div>
                <div className="text-[11px] text-ink-muted tabular-nums">
                  Lv.{mon.level} {mon.boxIndex !== null ? `• B${mon.boxIndex + 1}` : ''}
                </div>
              </button>
            ))}
          </div>
        )
      ) : (
        <div className="space-y-4">
          <LifeCounterBar run={run} onSetMaxLives={onSetMaxLives} onSetDeadOrder={onSetDeadOrder} />
          {dead.length === 0 ? (
            <EmptyState text="Zero deaths so far. Stay sharp!" />
          ) : (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {dead.map((mon) => (
                <button
                  key={mon.id}
                  type="button"
                  onClick={() => setSelected(mon)}
                  className="flex items-center gap-3 rounded-xl border border-rose-900/40 bg-panel p-3 text-left hover:border-rose-700/60 cursor-pointer"
                >
                  <PokemonSprite
                    speciesId={mon.speciesId}
                    bodySpeciesId={mon.fusionBodySpeciesId}
                    packId={run.packId}
                    spriteSet={spriteSet}
                    isShiny={mon.isShiny}
                    alt={mon.speciesName}
                    className="h-14 w-14 grayscale opacity-75 object-contain shrink-0"
                  />
                  <div className="min-w-0">
                    <div className="font-semibold text-ink truncate">{mon.nickname || mon.speciesName}</div>
                    <div className="text-xs text-ink-muted tabular-nums">
                      {mon.speciesName} • Lv.{mon.level}
                      {mon.deathNextBossName ? ` • before ${mon.deathNextBossName}` : ''}
                    </div>
                    <div className="mt-1 text-xs text-rose-300 truncate">{mon.deathCause || 'Fainted in battle'}</div>
                  </div>
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {selected && (
        <PokemonInspectorModal
          runId={run.id}
          packId={run.packId}
          bundle={bundle}
          canFuse={canFuse}
          gameVersion={run.gameVersion}
          defaultLevelUpOverride={run.ruleset.levelUpVersionOverride}
          defaultTmOverride={run.ruleset.tmVersionOverride}
          pokemon={selected}
          onClose={() => setSelected(null)}
          onUpdateStatus={async (status, cause) => {
            await onUpdatePokemon(selected.id, status, cause);
            setSelected(null);
          }}
          onRefreshRun={(updated) => {
            onRefreshRun?.(updated);
            setSelected(updated.pokemon.find((p) => p.id === selected.id) ?? null);
          }}
          onStartFuse={() => {
            const id = selected.id;
            setSelected(null);
            setFuseTargetId(id);
          }}
        />
      )}

      {fuseTargetId && bundle && onRefreshRun && (
        <FuseModal
          packId={run.packId ?? bundle.game.id}
          living={living}
          dex={bundle.pokemon}
          initialHeadId={fuseTargetId}
          onClose={() => setFuseTargetId(null)}
          onFuse={async (h, b, consume, nick) => {
            const updated = await api.fusePokemon(run.id, h, b, consume, nick);
            onRefreshRun(updated);
          }}
        />
      )}
    </div>
  );
}

function EmptyState({ text }: { text: string }) {
  return (
    <div className="rounded-xl border border-dashed border-line p-8 text-center text-sm text-ink-muted">
      {text}
    </div>
  );
}
