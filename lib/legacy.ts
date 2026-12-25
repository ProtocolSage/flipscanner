import { CATEGORY_IDS, EBAY_CONDITIONS, LISTING_FORMATS, normalizeAnalysis } from './analysis';
import type { Analysis } from './analysis';
import type { PhotoSet, ScanRecord } from './types';

// Reads scans saved by the first version. Their prices came from a model with
// web search switched off, so every comp is brought in as unsourced and the
// item falls back to a clearly labeled estimate until it is checked.

type Loose = Record<string, unknown>;

const obj = (v: unknown): Loose => (v && typeof v === 'object' ? (v as Loose) : {});
const arr = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown, fallback = ''): string => (typeof v === 'string' ? v : fallback);
const num = (v: unknown): number => (typeof v === 'number' && Number.isFinite(v) ? v : 0);
const oneOf = <T extends string>(v: unknown, options: readonly T[], fallback: T): T =>
  options.includes(v as T) ? (v as T) : fallback;

/** Synchronous on purpose: awaiting anything else would end the upgrade transaction. */
export function dataUrlToBlob(dataUrl: string): Blob | null {
  const match = /^data:([^;,]+);base64,(.+)$/s.exec(dataUrl);
  if (!match) return null;
  try {
    const bytes = Uint8Array.from(atob(match[2]), (c) => c.charCodeAt(0));
    return new Blob([bytes], { type: match[1] });
  } catch {
    return null;
  }
}

function guessCategory(path: string): Analysis['category'] {
  const p = path.toLowerCase();
  if (/bean(ie|bag)|plush/.test(p)) return 'beanie';
  if (/vinyl|record/.test(p)) return 'vinyl';
  if (/card/.test(p)) return 'cards';
  if (/book|comic|magazine/.test(p)) return 'books';
  if (/toy|game/.test(p)) return 'toys';
  if (/electronic/.test(p)) return 'electronics';
  if (/cloth|shoe/.test(p)) return 'clothing';
  return oneOf(p, CATEGORY_IDS, 'other');
}

export function convertLegacyScan(raw: unknown): { record: ScanRecord; photos: PhotoSet } | null {
  const old = obj(raw);
  if (typeof old.id !== 'number') return null;
  const id = `v1-${old.id}`;
  const ident = obj(old.identification);
  const market = obj(old.market);
  const listing = obj(old.listing);
  const pricing = obj(listing.pricing);
  const format = obj(listing.format);
  const shipping = obj(listing.shipping);
  const cond = obj(listing.condition);
  const name = str(ident.name, 'Unidentified item');

  const analysis = normalizeAnalysis({
    identification: {
      name,
      maker: str(ident.maker),
      year: str(ident.year),
      variant: str(ident.variant),
      confidence: num(ident.confidence),
      nextPhoto: null,
    },
    category: guessCategory(str(listing.categoryPath)),
    searchQuery: name,
    condition: {
      ebayGrade: oneOf(cond.ebayGrade, EBAY_CONDITIONS, 'Used'),
      summary: str(cond.description),
      flaws: arr(obj(old.condition).notes).map((n) => str(n)),
    },
    comps: [],
    estimate: {
      low: num(market.low) || num(pricing.quick),
      high: num(market.high) || num(pricing.aggressive),
      reasoning: 'Carried over from the first version of the app, which did not check prices.',
    },
    listing: {
      title: str(listing.title, name),
      categoryPath: str(listing.categoryPath),
      itemSpecifics: arr(listing.itemSpecifics).map((s) => ({
        name: str(obj(s).name),
        value: str(obj(s).value),
      })),
      description: str(listing.description),
      format: {
        type: oneOf(format.type, LISTING_FORMATS, 'buy_it_now'),
        reasoning: str(format.reasoning),
      },
      shipping: {
        weightOz: num(shipping.weightOz),
        service: str(shipping.suggestedService),
        cost: num(shipping.estimatedCost),
        packing: str(shipping.notes),
      },
    },
    tips: arr(old.tips).map((t) => str(t)),
    risks: arr(obj(old.verdict).risks).map((r) => str(r)),
  });

  const originals = arr(old.thumbnails)
    .map((t) => dataUrlToBlob(str(t)))
    .filter((b): b is Blob => b !== null);

  return {
    photos: { id, originals, edited: [] },
    record: {
      id,
      createdAt: old.id,
      thumb: originals[0] ?? null,
      request: {
        askingPrice: typeof old.askingPrice === 'number' ? old.askingPrice : null,
        categoryHint: null,
        conditionHint: null,
        note: '',
      },
      soldPrices: [],
      listed: false,
      legacy: true,
      state: {
        status: 'ready',
        result: { analysis: { ...analysis, comps: [] }, sources: [], searched: false, model: str(old.model), costUsd: null },
        draft: {
          title: analysis.listing.title,
          description: analysis.listing.description,
          condition: analysis.condition.ebayGrade,
          price: num(pricing.recommended) || num(pricing.balanced),
        },
      },
    },
  };
}
