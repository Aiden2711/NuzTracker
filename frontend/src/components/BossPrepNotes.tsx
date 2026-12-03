import { useId, useState } from 'react';
import { Download, Save } from 'lucide-react';
import type { BossFight, Run } from '../types';

export function BossPrepNotes({ boss, run, onSave }: {
  boss: BossFight;
  run: Run;
  onSave: (bossId: string, notes: string) => Promise<void>;
}) {
  const fieldId = useId();
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [statuses, setStatuses] = useState<Record<string, 'saving' | 'saved' | 'error'>>({});
  const saved = run.bossNotes?.[boss.id] ?? '';
  const notes = drafts[boss.id] ?? saved;
  const status = statuses[boss.id];
  const dirty = notes !== saved;

  const save = async () => {
    setStatuses((prev) => ({ ...prev, [boss.id]: 'saving' }));
    try {
      await onSave(boss.id, notes);
      setDrafts((prev) => {
        if (prev[boss.id] !== notes) return prev;
        const remaining = { ...prev };
        delete remaining[boss.id];
        return remaining;
      });
      setStatuses((prev) => ({ ...prev, [boss.id]: 'saved' }));
    } catch {
      setStatuses((prev) => ({ ...prev, [boss.id]: 'error' }));
    }
  };

  const exportNotes = () => {
    const blob = new Blob([`${run.name} — ${boss.name} (${boss.title})\n\n${notes}\n`], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${boss.id.replace(/[^\w-]/g, '_')}-prep-notes.txt`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 0);
  };

  return (
    <div className="space-y-2">
      <label htmlFor={fieldId} className="block text-xs font-semibold uppercase tracking-wider text-ink-muted">Boss Prep Notes</label>
      <textarea
        id={fieldId}
        rows={5}
        value={notes}
        placeholder={`Notes for ${boss.name}`}
        onChange={(e) => {
          const value = e.target.value;
          setDrafts((prev) => ({ ...prev, [boss.id]: value }));
        }}
        className="w-full rounded-lg border border-line bg-canvas p-2.5 text-xs text-ink"
      />
      <div className="flex flex-wrap items-center gap-2 text-xs">
        <button type="button" disabled={!dirty || status === 'saving'} onClick={() => void save()} className="inline-flex items-center gap-1 rounded bg-emerald-600 px-2.5 py-1.5 font-medium text-white hover:bg-emerald-500 disabled:opacity-50">
          <Save className="h-3.5 w-3.5" /> Save notes
        </button>
        <button type="button" disabled={!notes.trim()} onClick={exportNotes} className="inline-flex items-center gap-1 rounded border border-line bg-sunken px-2.5 py-1.5 text-ink hover:border-slate-500 disabled:opacity-50">
          <Download className="h-3.5 w-3.5" /> Export .txt
        </button>
        <span role="status" className={status === 'error' ? 'text-rose-400' : 'text-ink-muted'}>
          {status === 'saving' ? 'Saving…' : status === 'error' ? 'Save failed. Try again.' : dirty ? 'Unsaved changes' : status === 'saved' ? 'Saved' : ''}
        </span>
      </div>
    </div>
  );
}
