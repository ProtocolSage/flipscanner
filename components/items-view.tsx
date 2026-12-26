'use client';

import { Camera, Download, LockKeyhole, Search } from 'lucide-react';
import { useMemo, useState } from 'react';
import { scanStore } from '@/hooks/use-scans';
import { requestLock } from '@/lib/api-client';
import { toCsv } from '@/lib/ebay';
import { money } from '@/lib/pricing';
import type { Snapshot } from '@/lib/scan-store';
import { isReady, type ReadyScan } from '@/lib/types';
import { ItemCard } from './item-card';
import { Button, FIELD, IconButton, linkButton } from './ui';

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

export function ItemsView({ scans, progress, loaded }: Pick<Snapshot, 'scans' | 'progress' | 'loaded'>) {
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
      <main className="mx-auto flex min-h-dvh max-w-lg flex-col justify-end gap-6 px-6 pb-12">
        <h1 className="font-display text-7xl font-extrabold leading-[0.88]">Nothing here yet</h1>
        <p className="text-lg text-soft">Scan something and it lands here. Items stay on this phone until you delete them.</p>
        <a href="#/" className={`${linkButton('lemon')} min-h-14 text-lg`}>
          <Camera className="size-6" aria-hidden />
          Open the camera
        </a>
      </main>
    );
  }

  const ready = shown.filter(isReady);
  const total = ready.reduce((sum, s) => sum + s.state.draft.price, 0);
  const failed = scans.filter((s) => s.state.status === 'failed').length;

  return (
    <>
      <main className="mx-auto max-w-lg px-4 pb-36 pt-[max(1.25rem,env(safe-area-inset-top))] md:max-w-4xl">
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="font-display text-7xl font-extrabold leading-[0.9]">
              {ready.length > 0 ? money(total) : 'Items'}
            </h1>
            {ready.length > 0 && (
              <p className="mt-2 text-soft">
                in {ready.length} {ready.length === 1 ? 'item' : 'items'}, at your list prices
              </p>
            )}
          </div>
          <IconButton label="Export to a spreadsheet" onClick={() => downloadCsv(ready)} disabled={ready.length === 0} className="bg-raised">
            <Download className="size-5" aria-hidden />
          </IconButton>
        </div>

        <div className="relative mt-6">
          <Search className="pointer-events-none absolute left-4 top-1/2 size-5 -translate-y-1/2 text-soft" aria-hidden />
          <input type="search" aria-label="Search items" placeholder="Search" value={query} onChange={(e) => setQuery(e.target.value)} className={`${FIELD} rounded-full pl-12`} />
        </div>
        <div role="group" aria-label="Show" className="mt-3 flex gap-2">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className="min-h-11 rounded-full bg-raised px-5 font-semibold aria-pressed:bg-text aria-pressed:text-ground"
            >
              {f.label}
            </button>
          ))}
        </div>
        {failed > 1 && (
          <Button variant="punch" className="mt-4 w-full" onClick={() => scanStore.retryFailed()}>
            Try all {failed} failed scans again
          </Button>
        )}

        {shown.length === 0 ? (
          <p className="py-16 text-center text-soft">No items match.</p>
        ) : (
          <ul className="mt-6 grid grid-cols-2 gap-x-3 gap-y-6 md:grid-cols-4">
            {shown.map((s) => <ItemCard key={s.id} scan={s} progress={progress[s.id]} />)}
          </ul>
        )}

        <button
          type="button"
          onClick={() => {
            void requestLock();
            scanStore.lock();
          }}
          className="mx-auto mt-12 flex min-h-11 items-center gap-2 px-4 text-soft"
        >
          <LockKeyhole className="size-4" aria-hidden />
          Lock this phone
        </button>
      </main>

      <a
        href="#/"
        className="fixed inset-x-0 bottom-[max(1.25rem,env(safe-area-inset-bottom))] z-10 mx-auto flex h-16 w-fit items-center gap-3 rounded-full bg-lemon px-7 font-display text-xl font-bold text-black shadow-[0_8px_30px_rgb(0_0_0/0.35)] transition-transform active:scale-95"
      >
        <Camera className="size-7" aria-hidden />
        Scan
      </a>
    </>
  );
}
