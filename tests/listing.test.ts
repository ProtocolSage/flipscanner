import { describe, expect, it } from 'vitest';
import { normalizeAnalysis, trimTitle } from '@/lib/analysis';
import { listingText, soldSearchUrl, toCsv } from '@/lib/ebay';
import { convertLegacyScan } from '@/lib/legacy';
import { makeAnalysis, makeScan } from './fixtures';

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
      identification: { name: ' ', maker: '', year: '', variant: '', confidence: 400, nextPhoto: null },
      comps: [{ title: 'x', price: -5, kind: 'sold', source: '', url: null, date: null }],
    })
  );
  expect(a.estimate).toMatchObject({ low: 5, high: 20 });
  expect(a.identification).toMatchObject({ name: 'Unidentified item', confidence: 100 });
  expect(a.comps).toEqual([]);
});

it('builds a sold-items search', () => {
  const u = new URL(soldSearchUrl('AC/DC "Back in Black" & more'));
  expect(u.searchParams.get('_nkw')).toBe('AC/DC "Back in Black" & more');
  expect([u.searchParams.get('LH_Sold'), u.searchParams.get('LH_Complete')]).toEqual(['1', '1']);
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
    expect(state.result.analysis.comps).toEqual([]);
    expect(state.result.analysis.category).toBe('beanie');
  });
  it('survives a record with nothing in it, and skips one with no id', () => {
    expect(convertLegacyScan({ id: 5 })).not.toBeNull();
    expect([null, 'x', {}].map(convertLegacyScan)).toEqual([null, null, null]);
  });
});
