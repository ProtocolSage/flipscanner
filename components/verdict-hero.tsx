'use client';

import { ArrowLeft, Images } from 'lucide-react';
import { useRef } from 'react';
import { money, type Valuation } from '@/lib/pricing';
import { describeWork } from '@/lib/progress';
import type { Progress } from '@/lib/scan-store';
import type { ReadyScan } from '@/lib/types';
import { VERDICT_WORD, judge } from '@/lib/verdict';
import { PhotoViewer } from './photo-viewer';
import { BlobImage } from './ui';
import { Working } from './working';

function basisText({ basis, count, sameItem }: Valuation): string {
  const n = (one: string, many: string) => `${count} ${count === 1 ? one : many}`;
  switch (basis) {
    case 'your-sales':
      return `From ${n('sold price', 'sold prices')} you entered`;
    case 'web-sales':
      return `From ${n('sale', 'sales')} of ${sameItem ? 'this item' : 'similar items'} found online`;
    case 'web-prices':
      return sameItem
        ? `From ${n('asking price', 'asking prices')} for this item, not sales`
        : `From ${n('asking price', 'asking prices')} for similar items, not sales`;
    case 'estimate':
      return 'A guess, until real prices are found';
  }
}

/** As large as the word can go and still fit across the phone, up to a cap for wide screens. */
const fitWidth = (word: string) => `min(${Math.min(34, 128 / word.length)}vw, ${Math.min(10, 40 / word.length)}rem)`;

/** The answer floods the top of the screen. Its color is the verdict. */
export function VerdictHero({ scan, progress }: { scan: ReadyScan; progress: Progress | undefined }) {
  const viewerRef = useRef<HTMLDialogElement>(null);
  const { valuation, verdict, sticker } = judge(scan);
  const { prices } = valuation;
  const work = describeWork(scan, progress);
  const { name, confidence } = scan.state.result.analysis.identification;
  const word = verdict ? VERDICT_WORD[verdict.action] : prices.fair > 0 ? money(prices.fair) : 'No price';

  return (
    <header className="bg-ground text-black">
      {/* The key replays the flood when the answer changes. */}
      <div
        key={`${verdict?.action}-${valuation.basis}`}
        className={`animate-flood pb-14 pt-[max(0.75rem,env(safe-area-inset-top))] ${sticker}`}
      >
        <div className="mx-auto max-w-lg px-4">
          {/* Raised, because the box around type this large reaches over the arrow. */}
          <a href="#/items" aria-label="Back to items" className="relative z-10 -ml-2 grid size-12 place-items-center rounded-full">
            <ArrowLeft className="size-7" aria-hidden />
          </a>
          <p className="mt-1 whitespace-nowrap font-display font-extrabold leading-[0.9]" style={{ fontSize: fitWidth(word) }}>
            {word}
          </p>
          <div className="mt-6 flex items-center gap-4">
            <button
              type="button"
              aria-label="See photos"
              onClick={() => viewerRef.current?.showModal()}
              className="relative size-28 shrink-0 overflow-hidden rounded-[22px] bg-black/10 transition-transform active:scale-95"
            >
              {scan.thumb && <BlobImage blob={scan.thumb} alt="" className="size-full object-cover" />}
              <span className="absolute bottom-1.5 right-1.5 grid size-8 place-items-center rounded-full bg-black text-white">
                <Images className="size-4" aria-hidden />
              </span>
            </button>
            <div className="min-w-0">
              {verdict ? (
                <p className="font-display text-2xl font-bold leading-tight">
                  {verdict.maxBuy > 0 ? `Pay up to ${money(verdict.maxBuy)}` : 'No room for profit'}
                  <span className="block text-lg font-medium">They want {money(scan.request.askingPrice)}</span>
                </p>
              ) : (
                prices.fair > 0 && (
                  <p className="font-display text-2xl font-bold leading-tight">
                    List it for this
                    <span className="block text-lg font-medium">{money(prices.quick)} fast, {money(prices.high)} slow</span>
                  </p>
                )
              )}
              {work ? (
                <p className="mt-2 font-medium" role="status">
                  Checking real prices
                  <Working work={work} className="text-[15px]" />
                </p>
              ) : (
                <p className="mt-2 font-medium">{basisText(valuation)}</p>
              )}
            </div>
          </div>
          {verdict?.heldBack && !work && (
            <p className="mt-4 text-lg font-semibold">
              {verdict.heldBack === 'unproven'
                ? 'The numbers say buy, but no real sale backs them yet. Check what sold on eBay first.'
                : valuation.sameItem
                  ? `The numbers say buy, but Grok is only ${confidence}% sure what this is. Compare it with what sold on eBay first.`
                  : 'The numbers say buy, but those sales are for similar items. Check what this one sold for on eBay first.'}
            </p>
          )}
        </div>
      </div>
      <PhotoViewer dialogRef={viewerRef} scanId={scan.id} itemName={name} />
    </header>
  );
}
