import { useMemo, useState } from 'react';
import { ArrowLeftRight, Sparkles, X } from 'lucide-react';
import { computeFusionStats, computeFusionTypes } from '../lib/fusion';
import { locName, typeChipStyle, useI18n } from '../lib/i18n';
import type { LsPokemon, TrackedPokemon } from '../types';
import { PokemonSprite } from './PokemonSprite';

interface FuseModalProps {
  packId: string;
  living: TrackedPokemon[];
  dex: LsPokemon[];
  initialHeadId?: string;
  onClose: () => void;
  onFuse: (headPokemonId: string, bodyPokemonId: string, consumeBody: boolean, nickname?: string) => Promise<void>;
}

export function FuseModal({ packId, living, dex, initialHeadId, onClose, onFuse }: FuseModalProps) {
  const { lang, t } = useI18n();
  const eligible = living.filter((p) => !p.fusionBodySpeciesId);
  const [headId, setHeadId] = useState(initialHeadId ?? eligible[0]?.id ?? '');
  const [bodyId, setBodyId] = useState(eligible.find((p) => p.id !== (initialHeadId ?? eligible[0]?.id))?.id ?? '');
  const [consumeBody, setConsumeBody] = useState(true);
  const [nickname, setNickname] = useState('');
  const [saving, setSaving] = useState(false);

  const headMon = eligible.find((p) => p.id === headId);
  const bodyMon = eligible.find((p) => p.id === bodyId);
  const dexMap = useMemo(() => new Map(dex.map((d) => [d.id, d])), [dex]);
  const headSp = headMon ? dexMap.get(headMon.speciesId) : undefined;
  const bodySp = bodyMon ? dexMap.get(bodyMon.speciesId) : undefined;

  const previewStats = headSp && bodySp ? computeFusionStats(headSp, bodySp) : null;
  const previewTypes = headSp && bodySp ? computeFusionTypes(headSp, bodySp) : null;

  const swap = () => {
    setHeadId(bodyId);
    setBodyId(headId);
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!headMon || !bodyMon || headMon.id === bodyMon.id || saving) return;
    setSaving(true);
    try {
      await onFuse(headMon.id, bodyMon.id, consumeBody, nickname.trim() || undefined);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <form
        onSubmit={(e) => void submit(e)}
        className="w-full max-w-lg rounded-2xl border border-line bg-panel p-5 shadow-2xl space-y-4"
      >
        <div className="flex items-center justify-between">
          <h3 className="text-base font-bold text-ink flex items-center gap-2">
            <Sparkles className="h-4 w-4 text-emerald-400" />
            {t.fusion.title}
          </h3>
          <button type="button" onClick={onClose} className="text-ink-muted hover:text-ink cursor-pointer">
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label className="block text-[11px] font-medium text-ink-muted mb-1">{t.fusion.head}</label>
            <select
              value={headId}
              onChange={(e) => setHeadId(e.target.value)}
              className="w-full rounded-lg border border-line bg-sunken px-2.5 py-2 text-xs text-ink"
            >
              {eligible.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.nickname || p.speciesName} (Lv.{p.level} • {p.status})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="block text-[11px] font-medium text-ink-muted mb-1">{t.fusion.body}</label>
            <select
              value={bodyId}
              onChange={(e) => setBodyId(e.target.value)}
              className="w-full rounded-lg border border-line bg-sunken px-2.5 py-2 text-xs text-ink"
            >
              {eligible
                .filter((p) => p.id !== headId)
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.nickname || p.speciesName} (Lv.{p.level} • {p.status})
                  </option>
                ))}
            </select>
          </div>
        </div>

        {headMon && bodyMon && (
          <div className="rounded-xl border border-line bg-sunken p-3 flex flex-wrap items-center gap-4">
            <PokemonSprite
              speciesId={headMon.speciesId}
              bodySpeciesId={bodyMon.speciesId}
              packId={packId}
              isShiny={headMon.isShiny || bodyMon.isShiny}
              alt={`${headMon.speciesName}/${bodyMon.speciesName}`}
              className="h-20 w-20 object-contain shrink-0"
            />
            <div className="flex-1 min-w-0 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-bold text-ink">
                  {headSp ? locName(headSp.names, lang) : headMon.speciesName} /{' '}
                  {bodySp ? locName(bodySp.names, lang) : bodyMon.speciesName}
                </span>
                <button
                  type="button"
                  onClick={swap}
                  className="inline-flex items-center gap-1 rounded border border-line bg-panel px-2 py-1 text-[11px] text-ink-muted hover:text-ink cursor-pointer"
                >
                  <ArrowLeftRight className="h-3 w-3" /> {t.fusion.swapBtn}
                </button>
              </div>
              {previewTypes && (
                <div className="flex gap-1.5">
                  {previewTypes.map((tp, idx) => (
                    <span key={`${tp}-${idx}`} style={typeChipStyle(tp)} className="rounded px-2 py-0.5 text-[10px] font-bold uppercase">
                      {tp}
                    </span>
                  ))}
                </div>
              )}
              {previewStats && (
                <div className="grid grid-cols-7 gap-1 text-[10px] text-ink-muted tabular-nums">
                  <span>HP {previewStats.KP}</span>
                  <span>Atk {previewStats['Ang.']}</span>
                  <span>Def {previewStats['Vert.']}</span>
                  <span>SpA {previewStats['Sp.-A.']}</span>
                  <span>SpD {previewStats['Sp.-V.']}</span>
                  <span>Spe {previewStats['Init.']}</span>
                  <span className="font-bold text-ink">BST {previewStats.Summe}</span>
                </div>
              )}
            </div>
          </div>
        )}

        <div>
          <label className="block text-[11px] font-medium text-ink-muted mb-1">Custom Nickname (optional)</label>
          <input
            type="text"
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            placeholder={headMon?.nickname || ''}
            className="w-full rounded-lg border border-line bg-sunken px-3 py-1.5 text-xs text-ink"
          />
        </div>

        <label className="flex items-center gap-2 text-xs text-ink-muted cursor-pointer">
          <input type="checkbox" checked={consumeBody} onChange={(e) => setConsumeBody(e.target.checked)} />
          {t.fusion.consumeBody}
        </label>

        <div className="flex justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-line px-3 py-1.5 text-xs text-ink-muted hover:text-ink cursor-pointer"
          >
            {t.common.cancel}
          </button>
          <button
            type="submit"
            disabled={!headMon || !bodyMon || headMon.id === bodyMon.id || saving}
            className="rounded-lg bg-emerald-600 px-4 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50 cursor-pointer"
          >
            {t.fusion.fuseBtn}
          </button>
        </div>
      </form>
    </div>
  );
}
