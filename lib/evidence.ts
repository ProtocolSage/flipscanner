import type { WireComp } from './analysis';

export type Comp = Omit<WireComp, 'conflict'> & {
  /** True when the comp's page is one the search tool reported opening or citing. */
  sourced: boolean;
  /** How it differs from the item, such as "gold, not black". Empty for the item itself. */
  differs: string;
};

const words = (text: string): string[] => text.toLowerCase().match(/[a-z0-9]+/g) ?? [];

/**
 * A model asked what differs will always find something ("used", "8 inches").
 * It only counts if it contradicts something the item is known to be, so the
 * item's side of the conflict has to appear in the item's own description.
 */
export function differenceFrom(description: string, conflict: WireComp['conflict']): string {
  if (!conflict) return '';
  const known = new Set(words(description));
  const [page, item] = [words(conflict.page), words(conflict.item)];
  const real = page.length > 0 && item.some((w) => known.has(w)) && page.join(' ') !== item.join(' ');
  return real ? `${conflict.page.trim()}, not ${conflict.item.trim()}` : '';
}

/** Host + path, so tracking params, hashes and www. don't break a match. */
export function urlKey(url: string | null | undefined): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    if (u.protocol !== 'https:' && u.protocol !== 'http:') return null;
    const host = u.hostname.toLowerCase().replace(/^(www|m)\./, '');
    const path = decodeURIComponent(u.pathname).replace(/\/+$/, '').toLowerCase();
    return host + path;
  } catch {
    return null;
  }
}

/** Only http(s) links are ever rendered. Model output could hold anything. */
export const safeUrl = (url: string | null | undefined): string | null =>
  urlKey(url) ? (url as string) : null;

/**
 * A model can write a believable price next to a believable link. A comp only
 * counts toward a price if its page is in the list of pages the search returned.
 */
export function checkComps(comps: WireComp[], sources: string[], description: string): Comp[] {
  const seen = new Set(sources.map(urlKey).filter((k): k is string => k !== null));
  return comps.map(({ conflict, ...c }) => {
    const key = urlKey(c.url);
    // A bare domain proves nothing about one item's price.
    const specific = key !== null && key.includes('/');
    return {
      ...c,
      url: safeUrl(c.url),
      sourced: specific && seen.has(key),
      differs: differenceFrom(description, conflict),
    };
  });
}
