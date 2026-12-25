'use client';

import { ChevronRight } from 'lucide-react';
import { useEffect, useState } from 'react';
import { itemHref } from '@/hooks/use-route';
import { scanStore } from '@/hooks/use-scans';
import { valuationOf } from '@/lib/ebay';
import { judgeBuy, money } from '@/lib/pricing';
import { isReady, type ReadyScan, type ScanRecord } from '@/lib/types';
import { BlobImage, Button } from './ui';

const VERDICT_TEXT = { BUY: 'text-mint', MAYBE: 'text-foil', PASS: 'text-coral' } as const;
export const VERDICT_WORD = { BUY: 'Buy', MAYBE: 'Maybe', PASS: 'Pass' } as const;

export function verdictOf(scan: ReadyScan) {
  if (scan.request.askingPrice === null) return null;
  const { analysis } = scan.state.result;
  return judgeBuy(
    scan.request.askingPrice,
    valuationOf(scan),
    analysis.listing.shipping.cost,
    analysis.category,
    analysis.identification.confidence
  );
}

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return <>{Math.max(0, Math.round((now - since) / 1000))}s</>;
}

export function ScanRow({ scan }: { scan: ScanRecord }) {
  const { state } = scan;
  const scanning = state.status === 'scanning';
  const thumb = (
    <span className="relative block size-16 shrink-0 overflow-hidden rounded-lg bg-case">
      {scan.thumb && <BlobImage blob={scan.thumb} alt="" className="size-full object-cover" />}
      {scanning && (
        <span aria-hidden className="absolute inset-x-0 h-0.5 animate-sweep bg-signal shadow-[0_0_10px_2px_#5fe9dc]" />
      )}
    </span>
  );

  if (isReady(scan)) {
    const { identification } = scan.state.result.analysis;
    const verdict = verdictOf(scan);
    const basis = valuationOf(scan).basis;
    return (
      <li>
        <a href={itemHref(scan.id)} className="flex items-center gap-3 py-3">
          {thumb}
          <span className="min-w-0 flex-1">
            <span className="line-clamp-2 font-semibold leading-snug">{identification.name}</span>
            <span className="block text-sm text-mist">
              {scan.listed ? 'Listed' : basis === 'estimate' ? 'Estimate, not checked' : basis === 'web-prices' ? 'Asking prices only' : 'From sold prices'}
            </span>
          </span>
          <span className="text-right font-tag text-3xl font-extrabold leading-none">
            {verdict ? (
              <span className={VERDICT_TEXT[verdict.action]}>{VERDICT_WORD[verdict.action]}</span>
            ) : (
              money(scan.state.draft.price)
            )}
          </span>
          <ChevronRight className="size-5 shrink-0 text-mist" aria-hidden />
        </a>
      </li>
    );
  }

  const remove = (
    <Button variant="quiet" className="px-2" onClick={() => void scanStore.remove(scan.id)}>
      {state.status === 'failed' ? 'Remove' : 'Cancel'}
    </Button>
  );

  if (state.status === 'failed') {
    return (
      <li className="flex items-start gap-3 py-3">
        {thumb}
        <div className="min-w-0 flex-1">
          <p className="text-coral">{state.message}</p>
          <div className="mt-2 flex gap-2">
            <Button onClick={() => scanStore.retry(scan.id)}>Try again</Button>
            {remove}
          </div>
        </div>
      </li>
    );
  }

  return (
    <li className="flex items-center gap-3 py-3">
      {thumb}
      <div className="min-w-0 flex-1">
        <p className="font-semibold">{scanning ? 'Identifying and checking prices' : 'Waiting its turn'}</p>
        {scanning && (
          <p className="text-sm text-mist">
            <Elapsed since={state.startedAt} />
          </p>
        )}
      </div>
      {remove}
    </li>
  );
}
