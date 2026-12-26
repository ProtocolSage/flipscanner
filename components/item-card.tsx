'use client';

import { itemHref } from '@/hooks/use-route';
import { scanStore } from '@/hooks/use-scans';
import { money } from '@/lib/pricing';
import { describeWork } from '@/lib/progress';
import type { Progress } from '@/lib/scan-store';
import { isReady, type ScanRecord } from '@/lib/types';
import { VERDICT_WORD, judge } from '@/lib/verdict';
import { BlobImage, Button } from './ui';
import { Working } from './working';

function stickerFor(scan: ScanRecord): { color: string; text: string } {
  if (isReady(scan)) {
    const { verdict, sticker } = judge(scan);
    return { color: sticker, text: verdict ? VERDICT_WORD[verdict.action] : money(scan.state.draft.price) };
  }
  switch (scan.state.status) {
    case 'failed':
      return { color: 'bg-punch', text: 'Failed' };
    case 'scanning':
      return { color: 'bg-sky', text: 'Scanning' };
    default:
      return { color: 'bg-sky', text: 'Next up' };
  }
}

export function ItemCard({ scan, progress }: { scan: ScanRecord; progress: Progress | undefined }) {
  const { state } = scan;
  const { color, text } = stickerFor(scan);
  const work = describeWork(scan, progress);
  const name = isReady(scan)
    ? scan.state.result.analysis.identification.name
    : state.status === 'scanning'
      ? state.name
      : undefined;

  return (
    <li>
      <a href={itemHref(scan.id)} className="block rounded-[24px] transition-transform active:scale-[0.97]">
        <span className="relative block">
          <span className="block aspect-[4/5] overflow-hidden rounded-[24px] bg-raised">
            {scan.thumb && <BlobImage blob={scan.thumb} alt="" className="size-full object-cover" />}
          </span>
          {state.status === 'scanning' && (
            <span aria-hidden className="absolute inset-x-0 h-1 animate-sweep bg-sky shadow-[0_0_18px_4px_theme(colors.sky)]" />
          )}
          <span className={`absolute bottom-3 left-3 rounded-xl px-3 py-1.5 font-display text-2xl font-extrabold leading-none text-black ${color}`}>
            {text}
          </span>
          {scan.listed && (
            <span className="absolute right-3 top-3 rounded-full bg-black px-3 py-1 text-[13px] font-semibold text-white">Listed</span>
          )}
        </span>
        {name && <span className="mt-2 line-clamp-2 px-1 font-semibold">{name}</span>}
        {work ? (
          <Working work={work} className="mt-1 px-1 text-[15px] text-soft" />
        ) : (
          isReady(scan) && !judge(scan).proven && <span className="block px-1 text-[15px] text-soft">Not proven yet</span>
        )}
      </a>
      {state.status === 'failed' && (
        <>
          <p className="mt-2 px-1 text-[15px]">{state.message}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button variant="solid" className="min-h-11 px-4 text-[15px]" onClick={() => scanStore.retry(scan.id)}>Try again</Button>
            <Button className="min-h-11 px-4 text-[15px]" onClick={() => void scanStore.remove(scan.id)}>Remove</Button>
          </div>
        </>
      )}
    </li>
  );
}
