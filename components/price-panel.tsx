'use client';

import { ExternalLink, Plus, X } from 'lucide-react';
import { useState } from 'react';
import type { CSSProperties } from 'react';
import { scanStore } from '@/hooks/use-scans';
import type { Comp } from '@/lib/evidence';
import { counts, money, parsePrice, profitFor, type Strategy, type Valuation } from '@/lib/pricing';
import { describePrices } from '@/lib/progress';
import type { Progress } from '@/lib/scan-store';
import type { ReadyScan } from '@/lib/types';
import { Button, FIELD, IconButton } from './ui';
import { Working } from './working';

const STOPS: { id: Strategy; label: string }[] = [
  { id: 'quick', label: 'Sell fast' },
  { id: 'fair', label: 'Fair' },
  { id: 'high', label: 'Can wait' },
];

const KIND = {
  sold: { label: 'Sold', className: 'bg-lime text-black' },
  asking: { label: 'Asking', className: 'bg-tang text-black' },
  guide: { label: 'Guide', className: 'bg-raised text-text' },
} as const;

export function PricePanel({ scan, progress, valuation, query, onQueryChange, onSoldPrices, onPrice, onCost }: {
  scan: ReadyScan;
  progress: Progress | undefined;
  valuation: Valuation;
  query: string;
  onQueryChange: (q: string) => void;
  onSoldPrices: (prices: number[]) => void;
  onPrice: (price: number) => void;
  onCost: (cost: number | null) => void;
}) {
  const { analysis } = scan.state.result;
  return (
    <div className="space-y-10">
      <SoldEntry soldPrices={scan.soldPrices} onChange={onSoldPrices} query={query} onQueryChange={onQueryChange} />
      <Keep
        price={scan.state.draft.price}
        cost={scan.request.askingPrice}
        shipping={analysis.listing.shipping.cost}
        category={analysis.category}
        valuation={valuation}
        onPrice={onPrice}
        onCost={onCost}
      />
      <Found scan={scan} progress={progress} />
    </div>
  );
}

function SoldEntry({ soldPrices, onChange, query, onQueryChange }: {
  soldPrices: number[];
  onChange: (prices: number[]) => void;
  query: string;
  onQueryChange: (q: string) => void;
}) {
  const [entry, setEntry] = useState('');
  const [invalid, setInvalid] = useState(false);
  return (
    <section aria-labelledby="sold-title">
      <h2 id="sold-title" className="font-display text-3xl font-bold">What did they sell for?</h2>
      <p className="mt-2 text-soft">
        Open eBay below with your login, then add two or three sold prices that match yours. Leave shipping out.
      </p>
      <form
        className="relative mt-4"
        onSubmit={(e) => {
          e.preventDefault();
          const price = parsePrice(entry);
          setInvalid(price === null);
          if (price === null) return;
          onChange([...soldPrices, price]);
          setEntry('');
        }}
      >
        <label htmlFor="sold" className="sr-only">Price it sold for</label>
        <span aria-hidden className="pointer-events-none absolute left-5 top-1/2 -translate-y-1/2 font-display text-2xl font-bold text-soft">$</span>
        <input
          id="sold"
          inputMode="decimal"
          autoComplete="off"
          placeholder="0.00"
          value={entry}
          aria-invalid={invalid}
          aria-describedby={invalid ? 'sold-error' : undefined}
          onChange={(e) => {
            setEntry(e.target.value);
            setInvalid(false);
          }}
          className={`${FIELD} min-h-16 rounded-full pl-11 pr-16 font-display !text-2xl font-bold`}
        />
        <IconButton type="submit" label="Add sold price" className="absolute right-2 top-1/2 -translate-y-1/2 bg-text text-ground">
          <Plus className="size-6" aria-hidden />
        </IconButton>
      </form>
      {invalid && <p id="sold-error" role="alert" className="mt-2 w-fit rounded-full bg-punch px-4 py-1.5 font-semibold text-black">Enter a price like 5 or 24.99</p>}
      {soldPrices.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {soldPrices.map((p, i) => (
            <li key={`${p}-${i}`} className="animate-stick">
              <button
                type="button"
                aria-label={`Remove ${money(p)}`}
                onClick={() => onChange(soldPrices.filter((_, j) => j !== i))}
                className="flex min-h-11 items-center gap-2 rounded-xl bg-lime px-3 font-display text-xl font-extrabold text-black"
              >
                {money(p)}
                <X className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
      <label className="mt-4 block text-[15px] text-soft">
        eBay search
        <input value={query} onChange={(e) => onQueryChange(e.target.value)} className={`${FIELD} mt-1`} />
      </label>
    </section>
  );
}

function Keep({ price, cost, shipping, category, valuation, onPrice, onCost }: {
  price: number;
  cost: number | null;
  shipping: number;
  category: ReadyScan['state']['result']['analysis']['category'];
  valuation: Valuation;
  onPrice: (price: number) => void;
  onCost: (cost: number | null) => void;
}) {
  const [costEntry, setCostEntry] = useState(cost === null ? '' : String(cost));
  const [priceEntry, setPriceEntry] = useState<string | null>(null);
  const { quick, high } = valuation.prices;
  const step = high < 20 ? 0.5 : 1;
  // Wide enough to hold any price the user has typed.
  const min = Math.max(step, Math.floor(Math.min(quick * 0.6, price)));
  const max = Math.max(min + step * 10, Math.ceil(Math.max(high * 1.4, price)));
  const fill = `${((price - min) / (max - min)) * 100}%`;
  const p = profitFor(price, cost ?? 0, shipping, category);

  return (
    <section aria-labelledby="keep-title">
      <h2 id="keep-title" className="font-display text-3xl font-bold">Your price</h2>
      <div className="mt-3 flex items-end justify-between gap-3">
        <label className="relative">
          <span className="sr-only">Price in dollars</span>
          <span aria-hidden className="pointer-events-none absolute left-0 top-1/2 -translate-y-1/2 font-display text-5xl font-extrabold">$</span>
          <input
            id="price"
            inputMode="decimal"
            autoComplete="off"
            value={priceEntry ?? String(price)}
            onChange={(e) => {
              setPriceEntry(e.target.value);
              const next = parsePrice(e.target.value);
              if (next !== null) onPrice(next);
            }}
            onBlur={() => setPriceEntry(null)}
            className="w-44 bg-transparent pl-8 font-display !text-5xl font-extrabold"
          />
        </label>
        <p className={`rounded-2xl px-4 py-2 text-right text-black ${p.profit > 0 ? 'bg-lime' : 'bg-punch'}`}>
          <span className="block text-[15px] font-medium">You keep</span>
          <span className="font-display text-3xl font-extrabold leading-none">{money(p.profit)}</span>
        </p>
      </div>
      <input
        type="range"
        aria-label="Price"
        aria-valuetext={`${money(price)}, you keep ${money(p.profit)}`}
        min={min}
        max={max}
        step={step}
        value={price}
        onChange={(e) => {
          setPriceEntry(null);
          onPrice(Number(e.target.value));
        }}
        className="price-slider mt-3"
        style={{ '--fill': fill } as CSSProperties}
      />
      <div role="group" aria-label="Suggested prices" className="mt-1 grid grid-cols-3 gap-2">
        {STOPS.map((s) => (
          <button
            key={s.id}
            type="button"
            aria-pressed={price === valuation.prices[s.id]}
            onClick={() => {
              setPriceEntry(null);
              onPrice(valuation.prices[s.id]);
            }}
            className="min-h-14 rounded-2xl bg-raised px-2 text-[15px] aria-pressed:bg-text aria-pressed:text-ground"
          >
            <span className="block">{s.label}</span>
            <span className="block font-display text-lg font-bold leading-tight">{money(valuation.prices[s.id])}</span>
          </button>
        ))}
      </div>
      <dl className="mt-5 divide-y divide-line">
        <div className="flex min-h-12 items-center justify-between gap-4">
          <dt><label htmlFor="cost">What it costs you</label></dt>
          <dd className="relative">
            <span aria-hidden className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-soft">$</span>
            <input
              id="cost"
              inputMode="decimal"
              autoComplete="off"
              placeholder="0"
              value={costEntry}
              onChange={(e) => {
                setCostEntry(e.target.value);
                const next = parsePrice(e.target.value);
                if (next !== null || e.target.value.trim() === '') onCost(next);
              }}
              className="my-1 min-h-11 w-28 rounded-xl bg-raised pl-7 pr-3 text-right font-semibold placeholder:text-soft"
            />
          </dd>
        </div>
        <div className="flex min-h-12 items-center justify-between">
          <dt>eBay fees</dt>
          <dd className="pr-3 font-semibold">{money(p.fees)}</dd>
        </div>
      </dl>
      <p className="mt-2 text-[15px] text-soft">
        Assumes the buyer pays {money(shipping)} shipping and you have no eBay Store. Fees on sales tax aren&apos;t included.
      </p>
    </section>
  );
}

function CompList({ comps }: { comps: Comp[] }) {
  return (
    <ul className="mt-2 divide-y divide-line">
      {comps.map((c, i) => (
        <li key={`${c.url}-${i}`}>
          <a href={c.url ?? undefined} target="_blank" rel="noopener noreferrer" className="flex min-h-16 items-center gap-3 py-3">
            <span className="min-w-0 flex-1">
              <span className="line-clamp-2">{c.title}</span>
              <span className="mt-1 flex items-center gap-2 text-[15px] text-soft">
                <span className={`rounded-md px-2 py-0.5 text-[13px] font-semibold ${KIND[c.kind].className}`}>{KIND[c.kind].label}</span>
                <span className="truncate">{c.source}{c.date && `, ${c.date}`}</span>
              </span>
              {c.differs && <span className="mt-1 block text-[15px] text-soft">Different: {c.differs}</span>}
            </span>
            <span className={`font-display text-2xl font-bold ${c.differs ? 'text-soft' : ''}`}>{money(c.price)}</span>
            <ExternalLink className="size-4 shrink-0 text-soft" aria-label="Opens the source page" />
          </a>
        </li>
      ))}
    </ul>
  );
}

function Found({ scan, progress }: { scan: ReadyScan; progress: Progress | undefined }) {
  const { prices } = scan;
  const all = prices?.status === 'done' ? prices.result.comps : [];
  const matching = all.filter(counts);
  const lookalikes = all.filter((c) => c.sourced && c.differs);
  const dropped = all.length - matching.length - lookalikes.length;

  return (
    <section aria-labelledby="found-title">
      <h2 id="found-title" className="font-display text-3xl font-bold">Found online</h2>
      {prices?.status === 'checking' ? (
        <Working
          work={{ text: describePrices(progress), since: prices.startedAt }}
          className="mt-3 rounded-2xl bg-sky px-4 py-3 font-medium text-black"
        />
      ) : (
        matching.length === 0 && (
          <>
            <p className="mt-2 text-soft">
              {prices?.status === 'done'
                ? 'No page had a price for this exact item.'
                : (prices?.message ?? 'Prices were never checked for this item.')}
            </p>
            <Button className="mt-3" onClick={() => scanStore.recheckPrices(scan.id)}>
              {prices ? 'Look again' : 'Look for prices'}
            </Button>
          </>
        )
      )}
      {matching.length > 0 && <CompList comps={matching} />}
      {lookalikes.length > 0 && (
        <>
          <h3 className="mt-6 font-display text-xl font-bold">Similar, but not this one</h3>
          <p className="mt-1 text-soft">These don&apos;t count toward your price.</p>
          <CompList comps={lookalikes} />
        </>
      )}
      {dropped > 0 && (
        <p className="mt-2 text-[15px] text-soft">
          {dropped} more {dropped === 1 ? 'price was' : 'prices were'} left out because the page behind {dropped === 1 ? 'it' : 'them'} couldn&apos;t be confirmed.
        </p>
      )}
    </section>
  );
}
