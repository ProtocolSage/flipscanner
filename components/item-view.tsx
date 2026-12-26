'use client';

import { Camera, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import type { KeyboardEvent } from 'react';
import { scanStore } from '@/hooks/use-scans';
import { listingText, sellUrl, soldSearchUrl, valuationOf } from '@/lib/ebay';
import { MIN_CONFIDENCE } from '@/lib/pricing';
import type { Progress } from '@/lib/scan-store';
import { isReady, type ReadyScan, type ScanRecord } from '@/lib/types';
import { AboutPanel } from './about-panel';
import { ListingPanel } from './listing-panel';
import { PricePanel } from './price-panel';
import { ScanningItem } from './scanning-item';
import { Button, linkButton } from './ui';
import { VerdictHero } from './verdict-hero';

const TABS = [
  { id: 'price', label: 'Price' },
  { id: 'listing', label: 'Listing' },
  { id: 'about', label: 'About' },
] as const;
type Tab = (typeof TABS)[number]['id'];

interface Props {
  scan: ScanRecord;
  progress: Progress | undefined;
}

export function ItemView({ scan, progress }: Props) {
  return isReady(scan) ? (
    <ReadyItem scan={scan} progress={progress} />
  ) : (
    <ScanningItem scan={scan} progress={progress} />
  );
}

function ReadyItem({ scan, progress }: Props & { scan: ReadyScan }) {
  const [tab, setTab] = useState<Tab>('price');
  const { result, draft } = scan.state;
  const { analysis } = result;
  const { identification: id } = analysis;
  const [query, setQuery] = useState(analysis.searchQuery);
  const [copy, setCopy] = useState<'idle' | 'copied' | 'blocked'>('idle');
  const facts = [[id.maker, id.year, id.variant].filter(Boolean).join(', '), id.look].filter(Boolean).join('. ');
  const unsure = id.confidence < MIN_CONFIDENCE && !result.closer && !scan.legacy;

  const copyAndOpen = () => {
    // Both have to start inside the tap. Safari blocks a copy or a new tab that comes later.
    const copying = navigator.clipboard.writeText(listingText(scan));
    window.open(sellUrl(draft.title), '_blank', 'noopener');
    copying.then(
      () => setCopy('copied'),
      () => setCopy('blocked')
    );
  };

  const onTabKey = (e: KeyboardEvent) => {
    const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
    if (step === 0) return;
    const i = TABS.findIndex((t) => t.id === tab);
    const next = TABS[(i + step + TABS.length) % TABS.length].id;
    setTab(next);
    document.getElementById(`tab-${next}`)?.focus();
  };

  return (
    <>
      <VerdictHero scan={scan} progress={progress} />
      <main className="relative -mt-8 rounded-t-[32px] bg-ground">
        <div className="mx-auto max-w-lg px-5 pb-40 pt-7">
          <h1 className="font-display text-3xl font-bold leading-tight">{id.name}</h1>
          {facts && <p className="mt-1 text-soft">{facts}</p>}

          {unsure && (
            <div className="mt-4 flex items-center justify-between gap-3 rounded-[24px] bg-raised py-2 pl-5 pr-2">
              <p>Grok is only {id.confidence}% sure of this.</p>
              <Button variant="solid" onClick={() => scanStore.retry(scan.id, true)}>Look closer</Button>
            </div>
          )}

          {(scan.legacy || scan.rescanError) && (
            <div className="mt-5 rounded-[24px] bg-tang p-4 text-black">
              <p>
                {scan.rescanError
                  ? `The new scan didn't work, so this is the earlier result. ${scan.rescanError}`
                  : 'This came from the first version of the app, which never checked prices online.'}
              </p>
              <Button className="mt-3 !bg-black !text-white" onClick={() => scanStore.retry(scan.id)}>Scan again</Button>
            </div>
          )}

          {/* Opaque to the edges, so the page doesn't show above or around the tabs. */}
          <div className="sticky top-0 z-10 -mx-5 mb-5 mt-4 bg-ground px-5 pb-3 pt-[max(0.5rem,env(safe-area-inset-top))]">
            <div role="tablist" aria-label="About this item" onKeyDown={onTabKey} className="grid grid-cols-3 rounded-full bg-raised p-1">
              {TABS.map((t) => (
                <button
                  key={t.id}
                  id={`tab-${t.id}`}
                  type="button"
                  role="tab"
                  aria-selected={tab === t.id}
                  aria-controls="panel"
                  tabIndex={tab === t.id ? 0 : -1}
                  onClick={() => setTab(t.id)}
                  className="min-h-12 rounded-full font-semibold text-soft aria-selected:bg-text aria-selected:text-ground"
                >
                  {t.label}
                </button>
              ))}
            </div>
          </div>

          <div id="panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
            {tab === 'price' && (
              <PricePanel
                scan={scan}
                progress={progress}
                valuation={valuationOf(scan)}
                query={query}
                onQueryChange={setQuery}
                onSoldPrices={(soldPrices) => scanStore.setSoldPrices(scan.id, soldPrices)}
                onPrice={(price) => scanStore.updateDraft(scan.id, { price })}
                onCost={(askingPrice) => scanStore.update(scan.id, { request: { ...scan.request, askingPrice } })}
              />
            )}
            {tab === 'listing' && <ListingPanel scan={scan} onChange={(p) => scanStore.updateDraft(scan.id, p)} />}
            {tab === 'about' && <AboutPanel scan={scan} />}
          </div>
        </div>
      </main>

      {/* One main action, chosen by the tab, always under the thumb. */}
      <div className="pointer-events-none fixed inset-x-0 bottom-0 z-10 bg-gradient-to-t from-ground from-60% to-transparent px-4 pb-[max(1rem,env(safe-area-inset-bottom))] pt-8">
        <div className="pointer-events-auto mx-auto max-w-lg">
          {tab === 'listing' && copy !== 'idle' && (
            <div role="status" className={`mb-2 flex animate-stick items-center justify-between gap-3 rounded-[24px] py-2 pl-5 pr-2 text-black ${copy === 'copied' ? 'bg-lime' : 'bg-punch'}`}>
              <p className="font-semibold">
                {copy === 'copied'
                  ? scan.listed ? 'Marked as listed.' : 'Listing copied. Paste it into eBay.'
                  : 'This browser blocked the copy. Use the copy buttons by each field.'}
              </p>
              {copy === 'copied' && !scan.listed && (
                <Button className="!bg-black !text-white" onClick={() => scanStore.update(scan.id, { listed: true })}>
                  It&apos;s listed
                </Button>
              )}
            </div>
          )}
          <div className="flex gap-2">
            <a href="#/" aria-label="Scan another item" className={`${linkButton('raised')} size-14 !px-0`}>
              <Camera className="size-6" aria-hidden />
            </a>
            {tab === 'price' && (
              <a href={soldSearchUrl(query)} target="_blank" rel="noopener noreferrer" className={`${linkButton('solid')} min-h-14 flex-1 text-lg`}>
                See what sold on eBay
                <ExternalLink className="size-5" aria-hidden />
              </a>
            )}
            {tab === 'listing' && (
              <Button variant="solid" className="min-h-14 flex-1 text-lg" onClick={copyAndOpen}>
                Copy and open eBay
                <ExternalLink className="size-5" aria-hidden />
              </Button>
            )}
            {tab === 'about' && (
              <Button variant="solid" className="min-h-14 flex-1 text-lg" onClick={() => scanStore.update(scan.id, { listed: !scan.listed })}>
                {scan.listed ? 'Mark as not listed' : 'Mark as listed'}
              </Button>
            )}
          </div>
        </div>
      </div>
    </>
  );
}
