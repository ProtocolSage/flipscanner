import { describe, expect, it } from 'vitest';
import type { WireComp } from '@/lib/analysis';
import { checkComps, differenceFrom, safeUrl, urlKey } from '@/lib/evidence';

const comp = (url: string | null): WireComp => ({ title: 't', price: 5, kind: 'sold', conflict: null, source: 's', url, date: null });
const sourced = (url: string | null, sources: string[]) => checkComps([comp(url)], sources, '')[0].sourced;

describe('checkComps', () => {
  it('matches the same page despite www, tracking and slashes', () => {
    expect(sourced('https://www.discogs.com/release/123/?utm=1', ['https://discogs.com/release/123'])).toBe(true);
  });
  it('rejects an invented page on a real site', () => {
    expect(sourced('https://discogs.com/release/999', ['https://discogs.com/release/123'])).toBe(false);
  });
  it('rejects a bare domain and a missing link', () => {
    expect(sourced('https://discogs.com', ['https://discogs.com'])).toBe(false);
    expect(sourced(null, ['https://discogs.com/a'])).toBe(false);
  });
  it('rejects a lookalike host', () => {
    expect(sourced('https://discogs.com.evil.test/release/123', ['https://discogs.com/release/123'])).toBe(false);
  });
});

it('drops script and malformed links', () => {
  expect(['javascript:alert(1)', 'data:text/html,x', 'nope', '', null].map(safeUrl)).toEqual(Array(5).fill(null));
  expect(urlKey('https://x.test/%E0%A4%A')).toBeNull();
});

describe('differenceFrom', () => {
  // The item and the answers are from a real search.
  const differs = (page: string, item: string) =>
    differenceFrom('Item: Peace Sign Hand Sculpture\nLooks like: Black glossy metal hand, white square base', { page, item });

  it('keeps a real conflict', () => {
    expect(differs('gold', 'black')).toBe('gold, not black');
    expect(differs('Ceramic ', ' metal')).toBe('Ceramic, not metal');
  });
  it("drops trivia about things the item's description never mentions", () => {
    expect([differs('8 inches', 'size unknown'), differs('used', ''), differs('', 'black'), differs('Black', 'black')]).toEqual(['', '', '', '']);
    expect(differenceFrom('anything', null)).toBe('');
  });
});
