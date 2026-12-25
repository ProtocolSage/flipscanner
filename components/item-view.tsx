'use client';

import { Camera, ExternalLink } from 'lucide-react';
import { useState } from 'react';
import type { KeyboardEvent } from 'react';
import { scanStore } from '@/hooks/use-scans';
import { EBAY_SELL_URL, listingText, soldSearchUrl, valuationOf } from '@/lib/ebay';
import { isReady, type ReadyScan, type ScanRecord } from '@/lib/types';
import { AboutPanel } from './about-panel';
import { ItemCard } from './item-card';
import { ListingPanel } from './listing-panel';
import { PricePanel } from './price-panel';
import { Button, linkButton } from './ui';
import { VerdictHero } from './verdict-hero';

const TABS = [
  { id: 'price', label: 'Price' },
  { id: 'listing', label: 'Listing' },
  { id: 'about', label: 'About' },
] as const;
type Tab = (typeof TABS)[number]['id'];

export function ItemView({ scan }: { scan: ScanRecord }) {
  if (isReady(scan)) return <ReadyItem scan={scan} />;
  return (
    <main className="mx-auto max-w-xs px-4 pt-[max(1.25rem,env(safe-area-inset-top))]">
      <a href="#/items" className={`${linkButton('raised')} mb-5`}>Items</a>
      <ul><ItemCard scan={scan} /></ul>
    </main>
  );
}

function ReadyItem({ scan }: { scan: ReadyScan }) {
  const [tab, setTab] = useState<Tab>('price');
  const { result, draft } = scan.state;
  const { analysis } = result;
  const { identification: id } = analysis;
  const [query, setQuery] = useState(analysis.searchQuery);
  const [copyFailed, setCopyFailed] = useState(false);
  const valuation = valuationOf(scan);
  const facts = [id.maker, id.year, id.variant].filter(Boolean).join(', ');

  const setSoldPrices = (soldPrices: number[]) => {
    const before = valuation.prices.fair;
    const after = valuationOf({ ...scan, soldPrices }).prices.fair;
    scanStore.update(scan.id, { soldPrices });
    // Follow the new evidence unless the user has already set their own price.
    if (draft.price === before) scanStore.updateDraft(scan.id, { price: after });
  };

  const copyAndOpen = () => {
    // Open first: Safari blocks a new tab that isn't opened directly by the tap.
    window.open(EBAY_SELL_URL, '_blank', 'noopener');
    navigator.clipboard.writeText(listingText(scan)).then(
      () => setCopyFailed(false),
      () => setCopyFailed(true)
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
      <VerdictHero scan={scan} />
      <main className="relative -mt-8 rounded-t-[32px] bg-ground">
        <div className="mx-auto max-w-lg px-5 pb-40 pt-7">
          <h1 className="font-display text-3xl font-bold leading-tight">{id.name}</h1>
          {facts && <p className="mt-1 text-soft">{facts}</p>}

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

          <div role="tablist" aria-label="About this item" onKeyDown={onTabKey} className="sticky top-[max(0.5rem,env(safe-area-inset-top))] z-10 mb-8 mt-6 grid grid-cols-3 rounded-full bg-raised p-1">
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

          <div id="panel" role="tabpanel" aria-labelledby={`tab-${tab}`}>
            {tab === 'price' && (
              <PricePanel
                scan={scan}
                valuation={valuation}
                query={query}
                onQueryChange={setQuery}
                onSoldPrices={setSoldPrices}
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
        {copyFailed && <p role="alert" className="mx-auto mb-2 w-fit rounded-full bg-punch px-4 py-2 font-semibold text-black">Copying was blocked. Copy each field instead.</p>}
        <div className="pointer-events-auto mx-auto flex max-w-lg gap-2">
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
    </>
  );
}
