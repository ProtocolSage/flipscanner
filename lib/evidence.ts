import type { FACTS, Identified, WireComp } from './analysis';

type Item = Identified['identification'];

export type Comp = Omit<WireComp, 'differs'> & {
  /** True when the comp's page is one the search tool reported opening or citing. */
  sourced: boolean;
  /** Why it isn't this item, such as "gold, not black". Empty when it could be. */
  differs: string;
};

const words = (text: string): string[] => text.toLowerCase().match(/[a-z0-9]+/g) ?? [];

/** Plain words for materials and colors, and the narrower ones each covers. */
const COVERS: Record<string, string> = {
  metal: 'iron steel brass bronze copper aluminum aluminium pewter tin zinc silver gold alloy',
  ceramic: 'porcelain stoneware earthenware pottery china clay',
  plastic: 'vinyl acrylic resin pvc bakelite lucite',
  wood: 'oak pine walnut teak maple mahogany cedar bamboo',
  fabric: 'cotton wool polyester denim plush felt silk linen canvas',
  glass: 'crystal',
  gray: 'grey charcoal silver',
  white: 'ivory cream',
  brown: 'tan beige bronze',
  blue: 'navy teal cobalt',
  red: 'burgundy maroon crimson',
};
const withBroader = (list: string[]): Set<string> =>
  new Set([...list, ...Object.keys(COVERS).filter((plain) => words(COVERS[plain]).some((w) => list.includes(w)))]);

/** Whether one names the other, exactly or more broadly: "iron" and "metal" do, "iron" and "brass" don't. */
function sameStuff(a: string[], b: string[]): boolean {
  const [broadA, broadB] = [withBroader(a), withBroader(b)];
  return a.some((w) => broadB.has(w)) || b.some((w) => broadA.has(w));
}

/** The first and last year in "1972-1974", "c. 1989" or "1970s". */
function yearRange(text: string): [number, number] | null {
  const found = [...text.matchAll(/\b(1[5-9]\d\d|20\d\d)(s?)\b/g)].map((m) => ({ year: Number(m[1]), decade: !!m[2] }));
  if (found.length === 0) return null;
  return [Math.min(...found.map((f) => f.year)), Math.max(...found.map((f) => f.year + (f.decade ? 9 : 0)))];
}

/**
 * A model asked what differs will always find something. A difference only
 * counts when it contradicts a fact known about the item, and when the page's
 * own title doesn't agree with that fact after all.
 */
export function differenceFrom(item: Item, { title, differs }: Pick<WireComp, 'title' | 'differs'>): string {
  const page = differs?.page.trim();
  if (!differs || !page) return '';
  if (differs.in === 'item' || differs.in === 'quantity') return page;

  const known = item[differs.in].trim();
  // A page that names a maker when the item shows none is priced for that maker.
  if (!known) return differs.in === 'maker' ? page : '';

  return agrees(differs.in, known, page, title) ? '' : `${page}, not ${known}`;
}

function agrees(fact: (typeof FACTS)[number], known: string, page: string, title: string): boolean {
  if (fact === 'year') {
    const [ours, theirs] = [yearRange(known), yearRange(page)];
    return !ours || !theirs || (theirs[0] <= ours[1] && ours[0] <= theirs[1]);
  }
  const [ours, theirs, titled] = [words(known), words(page), words(title)];
  if (fact === 'color' || fact === 'material') return sameStuff(ours, [...titled, ...theirs]);
  const within = (a: string[], b: string[]) => a.every((w) => b.includes(w));
  // A title can settle who made it, but not which version. A promo copy carries
  // the same number as the regular one.
  return within(ours, theirs) || within(theirs, ours) || (fact === 'maker' && within(ours, titled));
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
export function checkComps(comps: WireComp[], sources: string[], item: Item): Comp[] {
  const seen = new Set(sources.map(urlKey).filter((k): k is string => k !== null));
  return comps.map((c) => {
    const key = urlKey(c.url);
    // A bare domain proves nothing about one item's price.
    const specific = key !== null && key.includes('/');
    return {
      ...c,
      url: safeUrl(c.url),
      sourced: specific && seen.has(key),
      differs: differenceFrom(item, c),
    };
  });
}
