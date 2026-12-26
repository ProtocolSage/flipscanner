import { describe, expect, it } from 'vitest';
import type { WireComp } from '@/lib/analysis';
import { checkComps, differenceFrom, safeUrl, urlKey } from '@/lib/evidence';

const ITEM = { name: 'Peace sign hand sculpture', maker: '', year: '', variant: '', color: 'black', material: 'metal', look: '', confidence: 35, nextPhoto: null };
const comp = (url: string | null): WireComp => ({ title: 't', price: 5, kind: 'sold', differs: null, source: 's', url, date: null });
const sourced = (url: string | null, sources: string[]) => checkComps([comp(url)], sources, ITEM)[0].sourced;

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
  type Claim = NonNullable<WireComp['differs']>;
  const differs = (claim: Claim, title = 't', item = ITEM) => differenceFrom(item, { title, differs: claim });

  it('keeps a real contradiction', () => {
    expect(differs({ in: 'color', page: 'gold' }, 'Gold Tone Metal Hand On Stone Base')).toBe('gold, not black');
    expect(differs({ in: 'material', page: 'marble' }, 'Marble Peace Sign Sculpture on Marble Base')).toBe('marble, not metal');
    expect(differs({ in: 'item', page: 'candle holder' })).toBe('candle holder');
    expect(differs({ in: 'quantity', page: 'lot of 5' })).toBe('lot of 5');
  });
  it('overrules a claim the page itself contradicts', () => {
    // A real search called this exact piece different because its stand is marble.
    const title = 'Sculpture Hand Statue Black Metal Peace Sign 8” Metallic Marble Stand Art';
    expect(differs({ in: 'material', page: 'marble' }, title)).toBe('');
    expect(differs({ in: 'color', page: 'matte black' })).toBe('');
  });
  it('knows cast iron is metal and grey is gray', () => {
    expect(differs({ in: 'material', page: 'cast iron' }, 'Cast Iron Peace Sign Hand Sculpture')).toBe('');
    const iron = { ...ITEM, color: 'gray', material: 'iron' };
    expect(differs({ in: 'material', page: 'metal' }, 't', iron)).toBe('');
    expect(differs({ in: 'color', page: 'grey' }, 't', iron)).toBe('');
    expect(differs({ in: 'material', page: 'brass' }, 't', iron)).toBe('brass, not iron');
    expect(differs({ in: 'material', page: 'resin' }, 'Peace Sign Hand Table Sculpture')).toBe('resin, not metal');
  });
  it('ignores facts that are not known, except a maker the item does not show', () => {
    expect(differs({ in: 'variant', page: '8 inch' })).toBe('');
    expect(differs({ in: 'year', page: '1970' })).toBe('');
    expect(differs({ in: 'maker', page: 'Jonathan Adler' })).toBe('Jonathan Adler');
    expect(differs({ in: 'color', page: ' ' })).toBe('');
    expect(differenceFrom(ITEM, { title: 't', differs: null })).toBe('');
  });
  it('trusts the page title about the maker, but not about the version', () => {
    const record = { ...ITEM, maker: 'Simon & Garfunkel', variant: 'Columbia 4-43396', color: 'black', material: 'vinyl' };
    const title = 'Simon & Garfunkel Sounds of Silence Columbia 4-43396 Promo';
    expect(differs({ in: 'maker', page: 'Columbia Records' }, title, record)).toBe('');
    expect(differs({ in: 'variant', page: 'promo' }, title, record)).toBe('promo, not Columbia 4-43396');
    expect(differs({ in: 'variant', page: '4-43396' }, title, record)).toBe('');
    expect(differs({ in: 'color', page: 'red' }, 'Sounds of Silence Red Wax', record)).toBe('red, not black');
    expect(differs({ in: 'variant', page: '2nd edition' }, 't', { ...ITEM, variant: '1st edition' })).toBe('2nd edition, not 1st edition');
  });
  it('compares years as ranges', () => {
    const from = (year: string, page: string) => differs({ in: 'year', page }, 't', { ...ITEM, year });
    expect([from('c. 1972', '1972'), from('1972-1974', '1973'), from('1970s', '1978'), from('unknown', '1978')]).toEqual(['', '', '', '']);
    expect(from('1967', '1980 reissue')).toBe('1980 reissue, not 1967');
  });
});
