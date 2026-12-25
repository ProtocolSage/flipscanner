'use client';

import { ArrowLeft, Images } from 'lucide-react';
import { useRef } from 'react';
import { money, type Valuation } from '@/lib/pricing';
import type { ReadyScan } from '@/lib/types';
import { VERDICT_WORD, judge } from '@/lib/verdict';
import { PhotoViewer } from './photo-viewer';
import { BlobImage } from './ui';

function basisText({ basis, count }: Valuation): string {
  const n = (one: string, many: string) => `${count} ${count === 1 ? one : many}`;
  switch (basis) {
    case 'your-sales':
      return `From ${n('sold price', 'sold prices')} you entered`;
    case 'web-sales':
      return `From ${n('sale', 'sales')} found online`;
    case 'web-prices':
      return `From ${n('asking or guide price', 'asking or guide prices')}, not sales`;
    case 'estimate':
      return 'A guess. No real prices found';
  }
}

/** As large as the word can go and still fit across the phone, up to a cap for wide screens. */
const fitWidth = (word: string) => `min(${Math.min(34, 128 / word.length)}vw, ${Math.min(10, 40 / word.length)}rem)`;

/** The answer floods the top of the screen. Its color is the verdict. */
export function VerdictHero({ scan }: { scan: ReadyScan }) {
  const viewerRef = useRef<HTMLDialogElement>(null);
  const { valuation, verdict, sticker } = judge(scan);
  const { prices } = valuation;
  const name = scan.state.result.analysis.identification.name;
  const word = verdict ? VERDICT_WORD[verdict.action] : prices.fair > 0 ? money(prices.fair) : 'No price';

  return (
    <header className="bg-ground text-black">
      {/* The key replays the flood when the answer changes. */}
      <div
        key={`${verdict?.action}-${valuation.basis}`}
        className={`animate-flood pb-14 pt-[max(0.75rem,env(safe-area-inset-top))] ${sticker}`}
      >
        <div className="mx-auto max-w-lg px-4">
          <a href="#/items" aria-label="Back to items" className="-ml-2 grid size-12 place-items-center rounded-full">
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
              <p className="mt-2 font-medium">{basisText(valuation)}</p>
            </div>
          </div>
          {verdict?.heldBack && (
            <p className="mt-4 text-lg font-semibold">The numbers say buy, but nothing proves them yet. Check sold prices first.</p>
          )}
        </div>
      </div>
      <PhotoViewer dialogRef={viewerRef} scanId={scan.id} itemName={name} />
    </header>
  );
}
