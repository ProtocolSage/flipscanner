'use client';

import { ExternalLink } from 'lucide-react';
import { useState } from 'react';
import { EBAY_CONDITIONS, TITLE_MAX, type EbayCondition } from '@/lib/analysis';
import { EBAY_SELL_URL, FORMAT_LABEL, listingText } from '@/lib/ebay';
import { money, parsePrice, type Strategy, type Valuation } from '@/lib/pricing';
import type { ListingDraft, ReadyScan } from '@/lib/types';
import { Button, CopyButton, FIELD, Section } from './ui';

const STRATEGIES: { id: Strategy; label: string }[] = [
  { id: 'quick', label: 'Sell fast' },
  { id: 'fair', label: 'Fair' },
  { id: 'high', label: 'Can wait' },
];

function Row({ id, label, copy, children }: { id: string; label: string; copy?: string; children: React.ReactNode }) {
  return (
    <div>
      <div className="flex min-h-11 items-center justify-between">
        <label htmlFor={id} className="font-semibold">{label}</label>
        {copy !== undefined && <CopyButton text={copy} label={label} />}
      </div>
      {children}
    </div>
  );
}

export function ListingEditor({ scan, valuation, onChange }: {
  scan: ReadyScan;
  valuation: Valuation;
  onChange: (patch: Partial<ListingDraft>) => void;
}) {
  const { draft, result } = scan.state;
  const { listing } = result.analysis;
  const [priceEntry, setPriceEntry] = useState<string | null>(null);
  const [copyFailed, setCopyFailed] = useState(false);
  const over = draft.title.length - TITLE_MAX;

  const copyAndOpen = () => {
    // Open first: Safari blocks a new tab that isn't opened directly by the tap.
    window.open(EBAY_SELL_URL, '_blank', 'noopener');
    navigator.clipboard.writeText(listingText(scan)).then(
      () => setCopyFailed(false),
      () => setCopyFailed(true)
    );
  };

  return (
    <Section title="eBay listing">
      <div className="space-y-3">
        <Row id="title" label="Title" copy={draft.title}>
          <textarea id="title" rows={2} value={draft.title} aria-describedby="title-count" onChange={(e) => onChange({ title: e.target.value.replace(/\n/g, ' ') })} className={`${FIELD} resize-none`} />
          <p id="title-count" className={`mt-1 text-sm ${over > 0 ? 'font-semibold text-coral' : 'text-mist'}`}>
            {over > 0 ? `${over} over eBay's limit of ${TITLE_MAX}` : `${draft.title.length} of ${TITLE_MAX} characters`}
          </p>
        </Row>

        <Row id="price" label="Price" copy={draft.price.toFixed(2)}>
          <div role="group" aria-label="Price options" className="mb-2 grid grid-cols-3 gap-1 rounded-lg border border-seam p-1">
            {STRATEGIES.map((s) => (
              <button
                key={s.id}
                type="button"
                aria-pressed={draft.price === valuation.prices[s.id]}
                onClick={() => {
                  setPriceEntry(null);
                  onChange({ price: valuation.prices[s.id] });
                }}
                className="min-h-12 rounded-md text-sm text-mist aria-pressed:bg-case aria-pressed:text-paper"
              >
                <span className="block">{s.label}</span>
                <span className="block font-tag text-xl font-extrabold leading-none">{money(valuation.prices[s.id])}</span>
              </button>
            ))}
          </div>
          <input
            id="price"
            inputMode="decimal"
            autoComplete="off"
            value={priceEntry ?? String(draft.price)}
            onChange={(e) => {
              setPriceEntry(e.target.value);
              const price = parsePrice(e.target.value);
              if (price !== null) onChange({ price });
            }}
            onBlur={() => setPriceEntry(null)}
            className={FIELD}
          />
          <p className="mt-1 text-sm text-mist">
            {FORMAT_LABEL[listing.format.type]}. {listing.format.reasoning}
          </p>
        </Row>

        <Row id="condition" label="Condition" copy={draft.condition}>
          <select id="condition" value={draft.condition} onChange={(e) => onChange({ condition: e.target.value as EbayCondition })} className={FIELD}>
            {EBAY_CONDITIONS.map((c) => <option key={c}>{c}</option>)}
          </select>
        </Row>

        <Row id="description" label="Description" copy={draft.description}>
          <textarea id="description" rows={9} value={draft.description} onChange={(e) => onChange({ description: e.target.value })} className={`${FIELD} leading-relaxed`} />
        </Row>

        <div>
          <div className="flex min-h-11 items-center justify-between">
            <h3 className="font-semibold">Item specifics</h3>
            <CopyButton label="Item specifics" text={listing.itemSpecifics.map((s) => `${s.name}: ${s.value}`).join('\n')} />
          </div>
          <dl className="divide-y divide-seam border-y border-seam">
            <div className="grid grid-cols-[2fr_3fr] gap-3 py-2">
              <dt className="text-mist">Category</dt>
              <dd>{listing.categoryPath}</dd>
            </div>
            {listing.itemSpecifics.map((s) => (
              <div key={s.name} className="grid grid-cols-[2fr_3fr] gap-3 py-2">
                <dt className="text-mist">{s.name}</dt>
                <dd>{s.value}</dd>
              </div>
            ))}
            <div className="grid grid-cols-[2fr_3fr] gap-3 py-2">
              <dt className="text-mist">Shipping</dt>
              <dd>
                {listing.shipping.service}, about {money(listing.shipping.cost)}, {listing.shipping.weightOz} oz.{' '}
                {listing.shipping.packing}
              </dd>
            </div>
          </dl>
        </div>

        <Button variant="primary" className="min-h-14 w-full text-lg" onClick={copyAndOpen}>
          Copy listing and open eBay
          <ExternalLink className="size-5" aria-hidden />
        </Button>
        {copyFailed && <p role="alert" className="text-coral">Copying was blocked. Use the Copy button on each field.</p>}
      </div>
    </Section>
  );
}
