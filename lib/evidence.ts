import type { WireComp } from './analysis';

export type Comp = WireComp & {
  /** True when the comp's page is one the search tool reported opening or citing. */
  sourced: boolean;
};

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
export function checkComps(comps: WireComp[], sources: string[]): Comp[] {
  const seen = new Set(sources.map(urlKey).filter((k): k is string => k !== null));
  return comps.map((c) => {
    const key = urlKey(c.url);
    // A bare domain proves nothing about one item's price.
    const specific = key !== null && key.includes('/');
    return { ...c, url: safeUrl(c.url), sourced: specific && seen.has(key) };
  });
}
