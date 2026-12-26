import { describe, expect, it } from 'vitest';
import { normalizeAnalysis, normalizeComps, trimTitle } from '@/lib/analysis';
import { listingText, sellUrl, soldSearchUrl, toCsv, valuationOf } from '@/lib/ebay';
import { convertLegacyScan } from '@/lib/legacy';
import { makeAnalysis, makePrices, makeScan } from './fixtures';

describe('trimTitle', () => {
  it('cuts at a word and never passes 80', () => {
    const full = 'Ty Beanie Baby Princess Diana Bear 1997 PVC Pellets Purple Rose Retired Mint Condition Tag';
    const t = trimTitle(full);
    expect(t.length).toBeLessThanOrEqual(80);
    expect(full.startsWith(`${t} `)).toBe(true); // Ends exactly where a word does.
    expect(t.endsWith('Mint')).toBe(true); // And keeps every word that fits.
  });
  it('still cuts one very long word', () => {
    expect(trimTitle('x'.repeat(200))).toHaveLength(80);
  });
  it('keeps a title of exactly 80', () => {
    const t = `${'a'.repeat(39)} ${'b'.repeat(40)}`;
    expect(trimTitle(t)).toBe(t);
  });
});

it('repairs swapped, negative and non-finite numbers', () => {
  const a = normalizeAnalysis(
    makeAnalysis({
      estimate: { low: 20, high: 5, reasoning: '' },
      identification: { name: ' ', maker: '', year: '', variant: '', look: '', confidence: 400, nextPhoto: null },
    })
  );
  expect(a.estimate).toMatchObject({ low: 5, high: 20 });
  expect(a.identification).toMatchObject({ name: 'Unidentified item', confidence: 100 });
  const comp = { title: 'x', kind: 'sold' as const, differs: '', source: '', url: null, date: null };
  expect(normalizeComps([-5, 0, NaN, 9.999].map((price) => ({ ...comp, price }))).map((c) => c.price)).toEqual([10]);
  const differs = (text: string) => normalizeComps([{ ...comp, price: 5, differs: text }])[0].differs;
  expect(['', ' ', 'None', 'none.', 'N/A', 'no difference', 'Same item'].map(differs)).toEqual(Array(7).fill(''));
  expect([' gold, not black ', 'no base', 'nothing on base'].map(differs)).toEqual(['gold, not black', 'no base', 'nothing on base']);
});

it('builds a sold-items search', () => {
  const u = new URL(soldSearchUrl('AC/DC "Back in Black" & more'));
  expect(u.searchParams.get('_nkw')).toBe('AC/DC "Back in Black" & more');
  expect([u.searchParams.get('LH_Sold'), u.searchParams.get('LH_Complete')]).toEqual(['1', '1']);
});

it('opens eBay with the title filled in', () => {
  const u = new URL(sellUrl('Bear & "Rose" 100% wool'));
  expect([u.host, u.searchParams.get('title')]).toEqual(['www.ebay.com', 'Bear & "Rose" 100% wool']);
});

it('values an item from its price search only once that is done', () => {
  expect(valuationOf(makeScan()).basis).toBe('estimate');
  expect(valuationOf(makeScan({ prices: { status: 'checking', startedAt: 1 } })).basis).toBe('estimate');
  expect(valuationOf(makeScan({ prices: { status: 'done', result: makePrices(10, 12) } }))).toMatchObject({ basis: 'web-sales', count: 2 });
});

it('copies the price the user chose', () => {
  const scan = makeScan();
  scan.state.draft.price = 31;
  expect(listingText(scan)).toContain('Price: $31 (Buy It Now)');
});

describe('toCsv', () => {
  it('quotes commas, quotes and line breaks', () => {
    const scan = makeScan();
    scan.state.draft.title = 'Bear, "Princess"';
    expect(toCsv([scan]).split('\r\n')[1].startsWith('"Bear, ""Princess""",')).toBe(true);
  });
  it('defuses cells that would run as formulas', () => {
    const scan = makeScan();
    scan.state.draft.title = '=HYPERLINK("http://evil.test")';
    expect(toCsv([scan]).split('\r\n')[1]).toMatch(/^"'=HYPERLINK/);
  });
  it('leaves profit blank when the cost is unknown', () => {
    const [head, row] = toCsv([makeScan()]).split('\r\n');
    expect(row.split(',')[head.split(',').indexOf('Est. profit')]).toBe('');
  });
});

describe('convertLegacyScan', () => {
  it('keeps the listing but drops the unchecked comps', () => {
    const out = convertLegacyScan({
      id: 1713050000000,
      identification: { name: 'Peanut', confidence: 80 },
      market: { low: 10, high: 30 },
      comps: [{ title: 'fake', price: 900, type: 'sold', source: 'eBay' }],
      listing: { title: 'Ty Peanut', categoryPath: 'Ty Beanie Babies', pricing: { recommended: 22 } },
      thumbnails: ['data:image/jpeg;base64,/9j/4AAQ', 'broken'],
    });
    expect(out?.record).toMatchObject({ id: 'v1-1713050000000', legacy: true });
    expect(out?.photos.originals).toHaveLength(1);
    const state = out?.record.state;
    if (state?.status !== 'ready') throw new Error('expected a ready item');
    expect(state.draft).toMatchObject({ title: 'Ty Peanut', price: 22 });
    expect(out?.record.prices).toBeUndefined();
    expect(state.result.analysis.category).toBe('beanie');
  });
  it('survives a record with nothing in it, and skips one with no id', () => {
    expect(convertLegacyScan({ id: 5 })).not.toBeNull();
    expect([null, 'x', {}].map(convertLegacyScan)).toEqual([null, null, null]);
  });
});
