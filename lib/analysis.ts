import { z } from 'zod';

// The one definition of what the model returns. `analysisWireSchema` is sent to
// xAI as the structured-output schema, so it holds only types and enums.
// `normalizeAnalysis` applies the limits that JSON Schema support varies on.

export const CATEGORY_IDS = [
  'beanie',
  'vinyl',
  'cards',
  'toys',
  'books',
  'electronics',
  'clothing',
  'other',
] as const;
export type CategoryId = (typeof CATEGORY_IDS)[number];

export const EBAY_CONDITIONS = [
  'New',
  'New with tags',
  'New without tags',
  'New with defects',
  'Open box',
  'Used',
  'Pre-owned',
  'Very Good',
  'Good',
  'Acceptable',
  'For parts or not working',
] as const;
export type EbayCondition = (typeof EBAY_CONDITIONS)[number];

export const LISTING_FORMATS = ['auction', 'buy_it_now', 'bin_with_offers'] as const;
export type ListingFormat = (typeof LISTING_FORMATS)[number];

export const TITLE_MAX = 80;

const compSchema = z.object({
  title: z.string(),
  price: z.number(),
  kind: z.enum(['sold', 'asking', 'guide']),
  source: z.string(),
  url: z.string().nullable(),
  date: z.string().nullable(),
});

export const analysisWireSchema = z.object({
  identification: z.object({
    name: z.string(),
    maker: z.string(),
    year: z.string(),
    variant: z.string(),
    confidence: z.number(),
    nextPhoto: z.string().nullable(),
  }),
  category: z.enum(CATEGORY_IDS),
  searchQuery: z.string(),
  condition: z.object({
    ebayGrade: z.enum(EBAY_CONDITIONS),
    summary: z.string(),
    flaws: z.array(z.string()),
  }),
  comps: z.array(compSchema),
  estimate: z.object({ low: z.number(), high: z.number(), reasoning: z.string() }),
  listing: z.object({
    title: z.string(),
    categoryPath: z.string(),
    itemSpecifics: z.array(z.object({ name: z.string(), value: z.string() })),
    description: z.string(),
    format: z.object({ type: z.enum(LISTING_FORMATS), reasoning: z.string() }),
    shipping: z.object({
      weightOz: z.number(),
      service: z.string(),
      cost: z.number(),
      packing: z.string(),
    }),
  }),
  tips: z.array(z.string()),
  risks: z.array(z.string()),
});

export type Analysis = z.infer<typeof analysisWireSchema>;
export type WireComp = Analysis['comps'][number];

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n));
const amount = (n: number) => (Number.isFinite(n) && n > 0 ? Math.round(n * 100) / 100 : 0);
const lines = (items: string[], max: number) =>
  items.map((s) => s.trim()).filter(Boolean).slice(0, max);

/** Cuts at a word boundary so a trimmed title never ends mid-word. */
export function trimTitle(title: string, max = TITLE_MAX): string {
  const clean = title.replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const cut = clean.slice(0, max + 1);
  const lastSpace = cut.lastIndexOf(' ');
  return (lastSpace > max * 0.6 ? cut.slice(0, lastSpace) : clean.slice(0, max)).trim();
}

export function normalizeAnalysis(raw: Analysis): Analysis {
  const low = amount(Math.min(raw.estimate.low, raw.estimate.high));
  const high = amount(Math.max(raw.estimate.low, raw.estimate.high));
  return {
    ...raw,
    identification: {
      ...raw.identification,
      name: raw.identification.name.trim() || 'Unidentified item',
      confidence: Math.round(clamp(raw.identification.confidence || 0, 0, 100)),
    },
    searchQuery: raw.searchQuery.replace(/\s+/g, ' ').trim() || raw.identification.name.trim(),
    condition: { ...raw.condition, flaws: lines(raw.condition.flaws, 10) },
    comps: raw.comps
      .map((c) => ({ ...c, price: amount(c.price) }))
      .filter((c) => c.price > 0)
      .slice(0, 12),
    estimate: { ...raw.estimate, low, high },
    listing: {
      ...raw.listing,
      title: trimTitle(raw.listing.title),
      itemSpecifics: raw.listing.itemSpecifics
        .filter((s) => s.name.trim() && s.value.trim())
        .slice(0, 20),
      shipping: {
        ...raw.listing.shipping,
        weightOz: amount(raw.listing.shipping.weightOz),
        cost: amount(raw.listing.shipping.cost),
      },
    },
    tips: lines(raw.tips, 5),
    risks: lines(raw.risks, 5),
  };
}
