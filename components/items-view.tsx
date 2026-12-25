'use client';

import { Download, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { toCsv } from '@/lib/ebay';
import { money } from '@/lib/pricing';
import { isReady, type ReadyScan, type ScanRecord } from '@/lib/types';
import { ScanRow } from './scan-row';
import { Button, FIELD } from './ui';

const FILTERS = [
  { id: 'all', label: 'All' },
  { id: 'todo', label: 'To list' },
  { id: 'listed', label: 'Listed' },
] as const;
type Filter = (typeof FILTERS)[number]['id'];

function downloadCsv(scans: ReadyScan[]) {
  // The byte-order mark makes Excel read accents correctly.
  const url = URL.createObjectURL(new Blob(['\ufeff', toCsv(scans)], { type: 'text/csv;charset=utf-8' }));
  const a = document.createElement('a');
  a.href = url;
  a.download = `flipscanner-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
}

export function ItemsView({ scans, loaded }: { scans: ScanRecord[]; loaded: boolean }) {
  const [query, setQuery] = useState('');
  const [filter, setFilter] = useState<Filter>('all');

  const shown = useMemo(() => {
    const words = query.toLowerCase().split(/\s+/).filter(Boolean);
    return scans.filter((s) => {
      if (filter === 'listed' && !s.listed) return false;
      if (filter === 'todo' && s.listed) return false;
      if (words.length === 0) return true;
      if (!isReady(s)) return false;
      const { identification: id } = s.state.result.analysis;
      const text = `${id.name} ${id.maker} ${id.year} ${id.variant} ${s.state.draft.title}`.toLowerCase();
      return words.every((w) => text.includes(w));
    });
  }, [scans, query, filter]);

  if (!loaded) return null;
  if (scans.length === 0) {
    return (
      <div className="py-16 text-center">
        <h1 className="font-tag text-4xl font-extrabold">Nothing scanned yet</h1>
        <p className="mx-auto mt-2 max-w-72 text-mist">Scan an item and it stays here, on this device, until you delete it.</p>
        <a href="#/" className="mt-6 inline-flex min-h-11 items-center rounded-lg bg-foil px-5 font-semibold text-velvet">Scan an item</a>
      </div>
    );
  }

  const ready = shown.filter(isReady);
  const total = ready.reduce((sum, s) => sum + s.state.draft.price, 0);

  return (
    <div>
      <div className="flex items-end justify-between gap-4">
        <div>
          <h1 className="font-tag text-5xl font-extrabold leading-none">{money(total)}</h1>
          <p className="mt-1 text-mist">
            List price of {ready.length} {ready.length === 1 ? 'item' : 'items'}
          </p>
        </div>
        <Button onClick={() => downloadCsv(ready)} disabled={ready.length === 0}>
          <Download className="size-5" aria-hidden />
          Export CSV
        </Button>
      </div>

      <div className="relative mt-5">
        <Search className="absolute left-3 top-1/2 size-5 -translate-y-1/2 text-mist" aria-hidden />
        <input type="search" aria-label="Search items" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} className={`${FIELD} pl-10`} />
      </div>

      <div role="group" aria-label="Show" className="mt-3 grid grid-cols-3 rounded-lg border border-seam p-1">
        {FILTERS.map((f) => (
          <button
            key={f.id}
            type="button"
            aria-pressed={filter === f.id}
            onClick={() => setFilter(f.id)}
            className="min-h-10 rounded-md font-semibold text-mist aria-pressed:bg-case aria-pressed:text-paper"
          >
            {f.label}
          </button>
        ))}
      </div>

      {shown.length === 0 ? (
        <p className="py-12 text-center text-mist">No items match.</p>
      ) : (
        <ul className="mt-4 divide-y divide-seam border-y border-seam">
          {shown.map((s) => <ScanRow key={s.id} scan={s} />)}
        </ul>
      )}
    </div>
  );
}
