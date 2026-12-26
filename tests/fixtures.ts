import type { Analysis } from '@/lib/analysis';
import type { Comp } from '@/lib/evidence';
import type { PriceResult, ReadyScan, ScanResult } from '@/lib/types';

export function makeAnalysis(patch: Partial<Analysis> = {}): Analysis {
  return {
    identification: { name: 'Ty Princess the Bear', maker: 'Ty', year: '1997', variant: 'PVC pellets', color: 'purple', material: 'plush', look: 'purple bear with a white rose', confidence: 90, nextPhoto: null },
    category: 'beanie',
    searchQuery: 'Ty Beanie Baby Princess Bear 1997 PVC',
    condition: { ebayGrade: 'Used', summary: 'Clean, with a creased swing tag.', flaws: ['Creased swing tag'] },
    estimate: { low: 4, high: 10, reasoning: 'Common bear.' },
    listing: {
      title: 'Ty Beanie Baby Princess Diana Bear 1997 PVC Pellets Purple',
      categoryPath: 'Collectibles > Animals > Ty Beanie Babies',
      itemSpecifics: [{ name: 'Brand', value: 'Ty' }],
      description: 'Princess the Bear.\n\nThe swing tag has a crease.',
      format: { type: 'buy_it_now', reasoning: 'Steady, low demand.' },
      shipping: { weightOz: 7, service: 'USPS Ground Advantage', cost: 5, packing: 'Poly mailer.' },
    },
    tips: [],
    risks: [],
    ...patch,
  };
}

export function makeResult(patch: Partial<Analysis> = {}): ScanResult {
  return { analysis: makeAnalysis(patch), model: 'grok-test', costUsd: 0.02 };
}

export const makeComp = (price: number, patch: Partial<Comp> = {}): Comp => ({
  title: 'Princess the Bear',
  price,
  kind: 'sold',
  differs: '',
  source: 'WorthPoint',
  url: `https://worthpoint.com/item/${price}`,
  date: null,
  sourced: true,
  ...patch,
});

export const makePrices = (...prices: number[]): PriceResult => ({
  comps: prices.map((p) => makeComp(p)),
  costUsd: 0.03,
});

export function makeScan(patch: Partial<ReadyScan> = {}): ReadyScan {
  const result = makeResult();
  return {
    id: 'a',
    createdAt: Date.UTC(2026, 11, 24),
    thumb: null,
    request: { askingPrice: null, categoryHint: null, conditionHint: null, note: '' },
    soldPrices: [],
    listed: false,
    state: {
      status: 'ready',
      result,
      draft: { title: result.analysis.listing.title, description: result.analysis.listing.description, condition: 'Used', price: 7 },
    },
    ...patch,
  };
}
