import { ExternalLink } from 'lucide-react';
import type { Comp } from '@/lib/evidence';
import { money } from '@/lib/pricing';
import { Section } from './ui';

const KIND = {
  sold: { label: 'Sold', className: 'text-mint' },
  asking: { label: 'Asking', className: 'text-foil' },
  guide: { label: 'Price guide', className: 'text-mist' },
} as const;

export function CompsList({ comps, searched }: { comps: Comp[]; searched: boolean }) {
  const sourced = comps.filter((c) => c.sourced);
  const dropped = comps.length - sourced.length;
  return (
    <Section title="Prices found online">
      {sourced.length === 0 ? (
        <p className="text-mist">
          {searched ? 'The search found no page with a matching price.' : 'The web search didn’t finish for this scan.'}
        </p>
      ) : (
        <ul className="divide-y divide-seam">
          {sourced.map((c, i) => (
            <li key={`${c.url}-${i}`}>
              <a href={c.url ?? undefined} target="_blank" rel="noopener noreferrer" className="flex min-h-14 items-center gap-3 py-2">
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 leading-snug">{c.title}</span>
                  <span className="text-sm text-mist">
                    <span className={`font-semibold ${KIND[c.kind].className}`}>{KIND[c.kind].label}</span> on {c.source}
                    {c.date && `, ${c.date}`}
                  </span>
                </span>
                <span className="font-tag text-2xl font-extrabold">{money(c.price)}</span>
                <ExternalLink className="size-4 shrink-0 text-mist" aria-label="Opens the source page" />
              </a>
            </li>
          ))}
        </ul>
      )}
      {dropped > 0 && (
        <p className="mt-2 text-sm text-mist">
          {dropped} more {dropped === 1 ? 'price was' : 'prices were'} left out because the page behind{' '}
          {dropped === 1 ? 'it' : 'them'} couldn&apos;t be confirmed.
        </p>
      )}
    </Section>
  );
}
