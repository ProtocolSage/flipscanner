import { z } from 'zod';

// The one definition of what the model returns. The wire schemas are sent to xAI
// as structured-output schemas, so they hold only types and enums. The normalize
// functions apply the limits that JSON Schema support varies on.
//
// A scan is two requests: one looks at the photos and writes the listing, the
// other searches for prices. Field order matters in the first. The model writes
// fields in this order, and the app shows the item as soon as `searchQuery` is in.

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

/** The facts a scan records about an item, which a priced item is compared on. */
export const FACTS = ['maker', 'variant', 'year', 'color', 'material'] as const;

const compSchema = z.object({
  title: z.string(),
  price: z.number(),
  kind: z.enum(['sold', 'asking', 'guide']),
  /** The first thing that rules the page's item out, and what the page says about it. */
  differs: z.object({ in: z.enum(['item', ...FACTS, 'quantity']), page: z.string() }).nullable(),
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
    color: z.string(),
    material: z.string(),
    look: z.string(),
    confidence: z.number(),
    nextPhoto: z.string().nullable(),
  }),
  category: z.enum(CATEGORY_IDS),
  searchQuery: z.string(),
  // Flaws come first, so the summary and grade follow from what was seen.
  condition: z.object({
    flaws: z.array(z.string()),
    summary: z.string(),
    ebayGrade: z.enum(EBAY_CONDITIONS),
  }),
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

/** What is known the moment the item is named, and all the price search needs. */
export const identifiedSchema = analysisWireSchema.pick({
  identification: true,
  category: true,
  searchQuery: true,
});
export type Identified = z.infer<typeof identifiedSchema>;

export const compsWireSchema = z.object({ comps: z.array(compSchema) });
export type WireComp = z.infer<typeof compSchema>;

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

export function normalizeIdentified(raw: Identified): Identified {
  const name = raw.identification.name.trim() || 'Unidentified item';
  return {
    identification: {
      ...raw.identification,
      name,
      confidence: Math.round(clamp(raw.identification.confidence || 0, 0, 100)),
    },
    category: raw.category,
    searchQuery: raw.searchQuery.replace(/\s+/g, ' ').trim() || name,
  };
}

export const normalizeComps = (raw: WireComp[]): WireComp[] =>
  raw
    .map((c) => ({ ...c, price: amount(c.price) }))
    .filter((c) => c.price > 0)
    .slice(0, 12);

export function normalizeAnalysis(raw: Analysis): Analysis {
  const low = amount(Math.min(raw.estimate.low, raw.estimate.high));
  const high = amount(Math.max(raw.estimate.low, raw.estimate.high));
  return {
    ...raw,
    ...normalizeIdentified(raw),
    condition: { ...raw.condition, flaws: lines(raw.condition.flaws, 10) },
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
