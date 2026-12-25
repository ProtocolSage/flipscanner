'use client';

import { EBAY_CONDITIONS, TITLE_MAX, type EbayCondition } from '@/lib/analysis';
import { FORMAT_LABEL } from '@/lib/ebay';
import { money } from '@/lib/pricing';
import type { ListingDraft, ReadyScan } from '@/lib/types';
import { CopyButton, FIELD } from './ui';

function Head({ htmlFor, label, copy }: { htmlFor: string; label: string; copy: string }) {
  return (
    <div className="flex items-center justify-between">
      <label htmlFor={htmlFor} className="font-display text-xl font-bold">{label}</label>
      <CopyButton text={copy} label={label} />
    </div>
  );
}

export function ListingPanel({ scan, onChange }: { scan: ReadyScan; onChange: (patch: Partial<ListingDraft>) => void }) {
  const { draft, result } = scan.state;
  const { listing } = result.analysis;
  const over = draft.title.length - TITLE_MAX;
  const facts = [
    { name: 'Category', value: listing.categoryPath },
    ...listing.itemSpecifics,
    { name: 'Shipping', value: `${listing.shipping.service}, about ${money(listing.shipping.cost)}, ${listing.shipping.weightOz} oz. ${listing.shipping.packing}` },
  ];
  return (
    <div className="space-y-6">
      <div>
        <Head htmlFor="title" label="Title" copy={draft.title} />
        <textarea id="title" rows={3} value={draft.title} aria-describedby="title-count" onChange={(e) => onChange({ title: e.target.value.replace(/\n/g, ' ') })} className={`${FIELD} resize-none font-semibold`} />
        <p id="title-count" className={`mt-2 w-fit text-[15px] ${over > 0 ? 'rounded-full bg-punch px-3 py-1 font-semibold text-black' : 'text-soft'}`}>
          {over > 0 ? `${over} over eBay's limit of ${TITLE_MAX}` : `${draft.title.length} of ${TITLE_MAX} characters`}
        </p>
      </div>
      <div>
        <Head htmlFor="description" label="Description" copy={draft.description} />
        <textarea id="description" rows={10} value={draft.description} onChange={(e) => onChange({ description: e.target.value })} className={`${FIELD} leading-relaxed`} />
      </div>
      <div>
        <Head htmlFor="condition" label="Condition" copy={draft.condition} />
        <select id="condition" value={draft.condition} onChange={(e) => onChange({ condition: e.target.value as EbayCondition })} className={`${FIELD} !border-r-[14px] border-transparent`}>
          {EBAY_CONDITIONS.map((c) => <option key={c}>{c}</option>)}
        </select>
      </div>
      <div>
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold">Item specifics</h2>
          <CopyButton label="Item specifics" text={listing.itemSpecifics.map((s) => `${s.name}: ${s.value}`).join('\n')} />
        </div>
        <dl className="divide-y divide-line">
          {facts.map((s) => (
            <div key={s.name} className="grid grid-cols-[2fr_3fr] gap-3 py-3">
              <dt className="text-soft">{s.name}</dt>
              <dd>{s.value}</dd>
            </div>
          ))}
        </dl>
      </div>
      <p className="rounded-2xl bg-raised p-4">
        <span className="font-semibold">{FORMAT_LABEL[listing.format.type]} at {money(draft.price)}.</span> {listing.format.reasoning}
      </p>
    </div>
  );
}
