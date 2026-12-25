'use client';

import { ExternalLink, X } from 'lucide-react';
import { useState } from 'react';
import { soldSearchUrl } from '@/lib/ebay';
import { money, parsePrice } from '@/lib/pricing';
import { Button, FIELD, Section } from './ui';

export function SoldCheck({
  initialQuery,
  soldPrices,
  onChange,
}: {
  initialQuery: string;
  soldPrices: number[];
  onChange: (prices: number[]) => void;
}) {
  const [query, setQuery] = useState(initialQuery);
  const [entry, setEntry] = useState('');
  const [invalid, setInvalid] = useState(false);

  return (
    <Section title="Check sold prices">
      <p className="mb-3 text-mist">
        Open eBay&apos;s sold listings with your login, then type in two or three that match yours. Leave shipping out.
        The price at the top updates.
      </p>
      <label className="block font-semibold">
        eBay search
        <input value={query} onChange={(e) => setQuery(e.target.value)} className={`${FIELD} mt-1 font-normal`} />
      </label>
      <a
        href={soldSearchUrl(query)}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-3 flex min-h-12 items-center justify-center gap-2 rounded-lg bg-foil px-4 font-semibold text-velvet hover:bg-[#ffcb60]"
      >
        See what sold on eBay
        <ExternalLink className="size-5" aria-hidden />
      </a>

      <form
        className="mt-4"
        onSubmit={(e) => {
          e.preventDefault();
          const price = parsePrice(entry);
          setInvalid(price === null);
          if (price === null) return;
          onChange([...soldPrices, price]);
          setEntry('');
        }}
      >
        <label htmlFor="sold" className="font-semibold">Price it sold for</label>
        <div className="mt-1 flex gap-2">
          <input
            id="sold"
            inputMode="decimal"
            autoComplete="off"
            placeholder="24.99"
            value={entry}
            aria-invalid={invalid}
            aria-describedby={invalid ? 'sold-error' : undefined}
            onChange={(e) => {
              setEntry(e.target.value);
              setInvalid(false);
            }}
            className={`${FIELD} aria-[invalid=true]:border-coral`}
          />
          <Button type="submit">Add</Button>
        </div>
        {invalid && <p id="sold-error" role="alert" className="mt-1 text-coral">Enter a price like 5 or 24.99.</p>}
      </form>

      {soldPrices.length > 0 && (
        <ul className="mt-3 flex flex-wrap gap-2">
          {soldPrices.map((p, i) => (
            <li key={`${p}-${i}`}>
              <button
                type="button"
                aria-label={`Remove ${money(p)}`}
                onClick={() => onChange(soldPrices.filter((_, j) => j !== i))}
                className="flex min-h-11 items-center gap-2 rounded-lg border border-mint/60 px-3 font-semibold text-mint"
              >
                {money(p)}
                <X className="size-4" aria-hidden />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Section>
  );
}
