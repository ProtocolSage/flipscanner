'use client';

import { ArrowLeft, Camera } from 'lucide-react';
import { scanStore } from '@/hooks/use-scans';
import { valuationOf } from '@/lib/ebay';
import { isReady, type ReadyScan, type ScanRecord } from '@/lib/types';
import { CompsList } from './comps-list';
import { ListingEditor } from './listing-editor';
import { PhotoStrip } from './photo-strip';
import { PriceTag } from './price-tag';
import { ProfitPanel } from './profit-panel';
import { ScanRow, verdictOf } from './scan-row';
import { SoldCheck } from './sold-check';
import { Button, ConfirmButton, Section } from './ui';

export function ItemView({ scan, onNeedSignIn }: { scan: ScanRecord; onNeedSignIn: (() => void) | null }) {
  return (
    <article className="space-y-6">
      <a href="#/items" className="-ml-1 inline-flex min-h-11 items-center gap-2 px-1 font-semibold text-mist hover:text-paper">
        <ArrowLeft className="size-5" aria-hidden />
        Items
      </a>
      {isReady(scan) ? (
        <ReadyItem scan={scan} onNeedSignIn={onNeedSignIn} />
      ) : (
        <ul className="border-y border-seam"><ScanRow scan={scan} /></ul>
      )}
    </article>
  );
}

function ReadyItem({ scan, onNeedSignIn }: { scan: ReadyScan; onNeedSignIn: (() => void) | null }) {
  const { result, draft } = scan.state;
  const { analysis } = result;
  const { identification: id } = analysis;
  const valuation = valuationOf(scan);
  const facts = [id.maker, id.year, id.variant].filter(Boolean).join(', ');
  const rescan = () => (onNeedSignIn ? onNeedSignIn() : scanStore.retry(scan.id));

  const setSoldPrices = (soldPrices: number[]) => {
    const before = valuation.prices.fair;
    const after = valuationOf({ ...scan, soldPrices }).prices.fair;
    scanStore.update(scan.id, { soldPrices });
    // Follow the new evidence unless the user has already set their own price.
    if (draft.price === before) scanStore.updateDraft(scan.id, { price: after });
  };

  return (
    <>
      <div>
        <h1 className="text-2xl font-bold leading-tight">{id.name}</h1>
        {facts && <p className="mt-1 text-mist">{facts}</p>}
      </div>

      {(scan.legacy || scan.rescanError) && (
        <div className="rounded-lg border border-foil/60 p-3">
          <p>
            {scan.rescanError
              ? `The rescan didn't work, so this is the earlier result. ${scan.rescanError}`
              : 'This came from the first version of the app, which never checked prices online. Rescan it for real ones.'}
          </p>
          <Button className="mt-2" onClick={rescan}>Rescan</Button>
        </div>
      )}

      <PriceTag valuation={valuation} verdict={verdictOf(scan)} askingPrice={scan.request.askingPrice} />

      {id.confidence < 85 && (
        <p className="flex gap-3">
          <Camera className="mt-0.5 size-5 shrink-0 text-foil" aria-hidden />
          <span>
            {id.confidence}% sure what this is.
            {id.nextPhoto && ` To settle it, photograph this: ${id.nextPhoto}`}
          </span>
        </p>
      )}

      <PhotoStrip scanId={scan.id} itemName={id.name} onNeedSignIn={onNeedSignIn} />

      <SoldCheck initialQuery={analysis.searchQuery} soldPrices={scan.soldPrices} onChange={setSoldPrices} />

      <CompsList comps={analysis.comps} searched={result.searched} />

      <ProfitPanel
        salePrice={draft.price}
        cost={scan.request.askingPrice}
        shipping={analysis.listing.shipping.cost}
        category={analysis.category}
        onCostChange={(askingPrice) => scanStore.update(scan.id, { request: { ...scan.request, askingPrice } })}
      />

      <Section title="Condition">
        <p>{analysis.condition.summary}</p>
        {analysis.condition.flaws.length > 0 && (
          <ul className="mt-2 list-disc space-y-1 pl-5 text-mist">
            {analysis.condition.flaws.map((f) => <li key={f}>{f}</li>)}
          </ul>
        )}
      </Section>

      {(analysis.risks.length > 0 || analysis.tips.length > 0) && (
        <Section title="Before you decide">
          <ul className="list-disc space-y-1 pl-5">
            {[...analysis.risks, ...analysis.tips].map((t) => <li key={t}>{t}</li>)}
          </ul>
        </Section>
      )}

      <ListingEditor scan={scan} valuation={valuation} onChange={(patch) => scanStore.updateDraft(scan.id, patch)} />

      <div className="flex flex-wrap items-center gap-3 border-t border-seam pt-5">
        <Button onClick={() => scanStore.update(scan.id, { listed: !scan.listed })}>
          {scan.listed ? 'Mark as not listed' : 'Mark as listed'}
        </Button>
        <ConfirmButton
          label="Delete item"
          question="Delete this item?"
          detail="Its photos and listing are removed from this device. This can't be undone."
          confirmLabel="Delete item"
          onConfirm={() => {
            window.location.hash = '#/items';
            void scanStore.remove(scan.id);
          }}
        />
      </div>
      <p className="text-sm text-mist">
        Read by {result.model || 'an earlier model'}
        {result.costUsd !== null && `. This scan cost ${(result.costUsd * 100).toFixed(1)}¢`}.
      </p>
    </>
  );
}
