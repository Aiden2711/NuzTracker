import { useEffect, useState } from 'react';
import { MapPin, Search } from 'lucide-react';
import { api } from '../api';
import type { GuidesResponse, Run } from '../types';

const CATEGORIES = ['All', 'HM / MO', 'Held Item', 'Evolution', 'Key Item'];

export function GuidesView({ run }: { run: Run }) {
  const [data, setData] = useState<GuidesResponse | null>(null);
  const [category, setCategory] = useState('All');
  const [query, setQuery] = useState('');

  useEffect(() => {
    void api.getGuides(run.id).then(setData).catch(() => setData(null));
  }, [run.id]);

  const items = (data?.guides ?? []).filter((g) => {
    if (category !== 'All' && g.category !== category) return false;
    if (query.trim()) {
      const q = query.toLowerCase();
      return g.name.toLowerCase().includes(q) || g.location.toLowerCase().includes(q) || g.notes.toLowerCase().includes(q);
    }
    return true;
  });

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-slate-100">HMs (MOs) &amp; Key Items Guide</h2>
          <p className="text-xs text-slate-400">{data?.gameTitle ?? run.gameTitle}</p>
        </div>

        <div className="relative w-full sm:w-64">
          <Search className="absolute left-3 top-2.5 h-4 w-4 text-slate-500" />
          <input
            type="text"
            placeholder="Search HM, item, or city..."
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            className="w-full rounded-lg border border-[#232c40] bg-[#111622] pl-9 pr-3 py-2 text-xs text-slate-100"
          />
        </div>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {CATEGORIES.map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`rounded-lg px-3 py-1.5 text-xs font-medium transition cursor-pointer ${
              category === cat ? 'bg-emerald-600 text-white' : 'bg-[#161c2c] text-slate-300 hover:bg-slate-800'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {!data?.hasPack || items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-[#232c40] p-8 text-center text-sm text-slate-400">
          {data?.hasPack
            ? 'No guide entries match your filter.'
            : `No curated HM / item guide for ${run.gameTitle} yet.`}
        </div>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-[#232c40] bg-[#111622]">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-[#232c40] text-xs uppercase text-slate-400">
              <tr>
                <th className="px-4 py-3">Item / HM</th>
                <th className="px-4 py-3">Category</th>
                <th className="px-4 py-3">Location</th>
                <th className="px-4 py-3">How to Obtain</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#232c40]/70">
              {items.map((item) => (
                <tr key={`${item.category}-${item.name}`} className="hover:bg-[#161c2c]/60">
                  <td className="px-4 py-3 font-medium text-slate-100">{item.name}</td>
                  <td className="px-4 py-3">
                    <span className="rounded border border-[#232c40] bg-[#0b0e14] px-2 py-0.5 text-[11px] text-slate-300">
                      {item.category}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-emerald-300">
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="h-3.5 w-3.5" />
                      {item.location}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-xs text-slate-300">{item.notes}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
