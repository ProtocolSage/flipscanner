'use client';

import { scanStore } from '@/hooks/use-scans';
import type { ReadyScan } from '@/lib/types';
import { Button, ConfirmButton } from './ui';

function List({ title, items }: { title: string; items: string[] }) {
  if (items.length === 0) return null;
  return (
    <section>
      <h2 className="font-display text-xl font-bold">{title}</h2>
      <ul className="mt-2 list-disc space-y-2 pl-5 marker:text-soft">
        {items.map((t) => <li key={t}>{t}</li>)}
      </ul>
    </section>
  );
}

export function AboutPanel({ scan }: { scan: ReadyScan }) {
  const { result } = scan.state;
  const costs = [result.costUsd, scan.prices?.status === 'done' ? scan.prices.result.costUsd : null];
  const cost = costs.reduce<number>((sum, c) => sum + (c ?? 0), 0);
  const { condition, identification, risks, tips } = result.analysis;
  return (
    <div className="space-y-8">
      <section>
        <h2 className="font-display text-xl font-bold">Is it the right item?</h2>
        <div aria-hidden className="mt-3 h-3 overflow-hidden rounded-full bg-raised">
          <div className="h-full rounded-full bg-text" style={{ width: `${identification.confidence}%` }} />
        </div>
        <p className="mt-2">
          {identification.confidence}% sure.
          {identification.nextPhoto && ` To settle it, photograph this: ${identification.nextPhoto}.`}
        </p>
      </section>
      <section>
        <h2 className="font-display text-xl font-bold">Condition</h2>
        <p className="mt-2">{condition.summary}</p>
        {condition.flaws.length === 0 && (
          <p className="mt-2 text-soft">Grok can miss damage in a photo. Look it over yourself before you list it.</p>
        )}
      </section>
      <List title="Flaws to mention" items={condition.flaws} />
      <List title="What could be wrong" items={risks} />
      <List title="Tips" items={tips} />
      <div className="grid gap-2">
        <Button onClick={() => scanStore.retry(scan.id, true)}>Look closer, about 30 seconds</Button>
        <ConfirmButton
          question="Delete this item?"
          detail="Its photos and listing are removed from this phone. This can't be undone."
          confirmLabel="Delete item"
          onConfirm={() => {
            window.location.hash = '#/items';
            void scanStore.remove(scan.id);
          }}
        >
          Delete item
        </ConfirmButton>
      </div>
      <p className="text-[15px] text-soft">
        Read by {result.model || 'an earlier model'}
        {cost > 0 && `. This scan cost ${(cost * 100).toFixed(1)}¢`}.
      </p>
    </div>
  );
}
