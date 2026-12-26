import type { Progress } from './scan-store';
import type { ScanRecord } from './types';

export interface Work {
  text: string;
  /** null while it waits its turn. */
  since: number | null;
}

/** What is happening to an item right now, in words. null when nothing is. */
export function describeWork({ state, prices }: ScanRecord, progress: Progress | undefined): Work | null {
  if (state.status === 'queued') return { text: 'Waiting its turn', since: null };
  if (state.status === 'scanning') {
    const text = state.name
      ? 'Writing the listing'
      : progress?.scan
        ? 'Grok is looking at your photos'
        : 'Sending your photos';
    return { text, since: state.startedAt };
  }
  if (prices?.status === 'checking') return { text: describePrices(progress), since: prices.startedAt };
  return null;
}

export function describePrices(progress: Progress | undefined): string {
  const news = progress?.prices;
  if (!news) return 'Looking for real prices';
  return news.type === 'searching' ? `Searching “${news.query}”` : `Reading ${news.site}`;
}
