'use client';

import { useState } from 'react';
import type { CategoryId } from '@/lib/analysis';
import { money, parsePrice, profitFor } from '@/lib/pricing';
import { FIELD, Section } from './ui';

export function ProfitPanel({
  salePrice,
  cost,
  shipping,
  category,
  onCostChange,
}: {
  salePrice: number;
  cost: number | null;
  shipping: number;
  category: CategoryId;
  onCostChange: (cost: number | null) => void;
}) {
  const [entry, setEntry] = useState(cost === null ? '' : String(cost));
  const p = profitFor(salePrice, cost ?? 0, shipping, category);
  return (
    <Section title="What you keep">
      <label className="block font-semibold">
        What it costs you
        <input
          inputMode="decimal"
          autoComplete="off"
          placeholder="0"
          value={entry}
          onChange={(e) => {
            setEntry(e.target.value);
            const next = parsePrice(e.target.value);
            if (next !== null || e.target.value.trim() === '') onCostChange(next);
          }}
          className={`${FIELD} mt-1 font-normal`}
        />
      </label>
      <dl className="mt-3 grid grid-cols-[1fr_auto] gap-y-1">
        <dt className="text-mist">Sells for</dt>
        <dd className="text-right">{money(salePrice)}</dd>
        <dt className="text-mist">eBay fees</dt>
        <dd className="text-right">−{money(p.fees)}</dd>
        <dt className="text-mist">Your cost</dt>
        <dd className="text-right">−{money(p.cost)}</dd>
        <dt className="mt-2 border-t border-seam pt-2 text-lg font-bold">You keep</dt>
        <dd className={`mt-2 border-t border-seam pt-2 text-right font-tag text-3xl font-extrabold leading-none ${p.profit > 0 ? 'text-mint' : 'text-coral'}`}>
          {money(p.profit)}
        </dd>
      </dl>
      <p className="mt-2 text-sm text-mist">
        Assumes the buyer pays {money(shipping)} shipping and you have no eBay Store. Fees on sales tax aren&apos;t included.
      </p>
    </Section>
  );
}
