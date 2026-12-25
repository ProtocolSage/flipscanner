'use client';

import { useEffect, useState } from 'react';
import { itemHref } from '@/hooks/use-route';
import { scanStore } from '@/hooks/use-scans';
import { money } from '@/lib/pricing';
import { isReady, type ScanRecord } from '@/lib/types';
import { VERDICT_WORD, judge } from '@/lib/verdict';
import { BlobImage, Button } from './ui';

function Elapsed({ since }: { since: number }) {
  const [now, setNow] = useState(since);
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, []);
  return <>{Math.max(0, Math.round((now - since) / 1000))}s</>;
}

const STICKER = 'absolute bottom-3 left-3 rounded-xl px-3 py-1.5 font-display text-2xl font-extrabold leading-none text-black';

/** Also used on its own page while a scan is still running. */
export function ItemCard({ scan }: { scan: ScanRecord }) {
  const { state } = scan;
  const photo = (
    <span className="block aspect-[4/5] overflow-hidden rounded-[24px] bg-raised">
      {scan.thumb && <BlobImage blob={scan.thumb} alt="" className="size-full object-cover" />}
    </span>
  );

  if (isReady(scan)) {
    const { verdict, sticker, proven } = judge(scan);
    return (
      <li>
        <a href={itemHref(scan.id)} className="block rounded-[24px] transition-transform active:scale-[0.97]">
          <span className="relative block">
            {photo}
            <span className={`${STICKER} ${sticker}`}>
              {verdict ? VERDICT_WORD[verdict.action] : money(scan.state.draft.price)}
            </span>
            {scan.listed && (
              <span className="absolute right-3 top-3 rounded-full bg-black px-3 py-1 text-[13px] font-semibold text-white">Listed</span>
            )}
          </span>
          <span className="mt-2 line-clamp-2 px-1 font-semibold">{scan.state.result.analysis.identification.name}</span>
          {!proven && <span className="block px-1 text-[15px] text-soft">Not checked yet</span>}
        </a>
      </li>
    );
  }

  const failed = state.status === 'failed';
  return (
    <li>
      <div className="relative">
        {photo}
        {state.status === 'scanning' && (
          <span aria-hidden className="absolute inset-x-0 h-1 animate-sweep bg-sky shadow-[0_0_18px_4px_theme(colors.sky)]" />
        )}
        <span className={`${STICKER} ${failed ? 'bg-punch' : 'bg-sky'}`}>
          {failed ? 'Failed' : state.status === 'scanning' ? <Elapsed since={state.startedAt} /> : 'Next up'}
        </span>
      </div>
      <p className="mt-2 px-1 text-[15px]">
        {failed ? state.message : state.status === 'scanning' ? 'Identifying and checking prices' : 'Waiting its turn'}
      </p>
      <div className="mt-2 flex flex-wrap gap-2">
        {failed && <Button variant="solid" className="min-h-11 px-4 text-[15px]" onClick={() => scanStore.retry(scan.id)}>Try again</Button>}
        <Button className="min-h-11 px-4 text-[15px]" onClick={() => void scanStore.remove(scan.id)}>{failed ? 'Remove' : 'Cancel'}</Button>
      </div>
    </li>
  );
}
