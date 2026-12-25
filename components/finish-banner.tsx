'use client';

import { X } from 'lucide-react';
import { useState } from 'react';
import { itemHref } from '@/hooks/use-route';
import { money } from '@/lib/pricing';
import { isReady, type ScanRecord } from '@/lib/types';
import { VERDICT_WORD, judge } from '@/lib/verdict';
import { BlobImage, IconButton } from './ui';

/** Drops in when a scan finishes, so the user can keep shooting until then. */
export function FinishBanner({ scans }: { scans: ScanRecord[] }) {
  /** Scans already finished when this screen opened, or dismissed since. */
  const [seen, setSeen] = useState(() => new Set(scans.filter(isReady).map((s) => s.id)));
  const done = scans.filter(isReady).find((s) => !seen.has(s.id));

  return (
    <div role="status" className="fixed inset-x-0 top-0 z-20 mx-auto max-w-lg px-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
      {done && <Banner key={done.id} scan={done} onDismiss={() => setSeen((s) => new Set(s).add(done.id))} />}
    </div>
  );
}

function Banner({ scan, onDismiss }: { scan: ScanRecord; onDismiss: () => void }) {
  if (!isReady(scan)) return null;
  const { verdict, valuation, sticker } = judge(scan);
  return (
    <div className={`flex animate-drop items-center rounded-[28px] text-black shadow-2xl ${sticker}`}>
      <a href={itemHref(scan.id)} className="flex min-w-0 flex-1 items-center gap-3 rounded-[28px] p-2.5">
        {scan.thumb && <BlobImage blob={scan.thumb} alt="" className="size-14 rounded-[18px] object-cover" />}
        <span className="min-w-0 flex-1">
          <span className="block font-display text-2xl font-extrabold leading-none">
            {verdict ? VERDICT_WORD[verdict.action] : money(valuation.prices.fair)}
          </span>
          <span className="mt-1 block truncate font-medium">{scan.state.result.analysis.identification.name}</span>
        </span>
      </a>
      <IconButton label="Dismiss" onClick={onDismiss}>
        <X className="size-5" aria-hidden />
      </IconButton>
    </div>
  );
}
