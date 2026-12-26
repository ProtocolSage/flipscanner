import type { Analysis, CategoryId } from './analysis';
import type { Comp } from './evidence';

// All money math lives here, in code, so it can be tested. The model supplies
// evidence; it never supplies a total, a fee, a profit or a verdict.

/** Where a price came from, strongest first. */
export type PriceBasis = 'your-sales' | 'web-sales' | 'web-prices' | 'estimate';
export type Strategy = 'quick' | 'fair' | 'high';
export type VerdictAction = 'BUY' | 'MAYBE' | 'PASS';

export interface Valuation {
  basis: PriceBasis;
  count: number;
  /** False when every price is for a lookalike, not for this item. */
  sameItem: boolean;
  low: number;
  high: number;
  prices: Record<Strategy, number>;
}

export interface Profit {
  salePrice: number;
  fees: number;
  shipping: number;
  cost: number;
  profit: number;
}

export interface Verdict {
  action: VerdictAction;
  /** The most to pay and still clear the target margin. */
  maxBuy: number;
  expectedProfit: number;
  /**
   * Why a BUY was held back to MAYBE: no real sale backs the price, or the sales
   * were found online for an item that may not be this one.
   */
  heldBack: 'unproven' | 'unsure' | null;
}

/** eBay US final value fees without a Store, checked December 2026. */
const FEE_RATE: Record<CategoryId, number> = {
  beanie: 0.136,
  vinyl: 0.136, // Vinyl is excluded from the higher music rate.
  cards: 0.1325,
  toys: 0.136,
  books: 0.153,
  electronics: 0.136,
  clothing: 0.136,
  other: 0.136,
};
const FEE_TIER_LIMIT = 7500;
const FEE_RATE_ABOVE = 0.0235;

const TARGET_MARGIN = 0.3;
const MIN_MARGIN = 0.1;
/** Below this, the model isn't sure enough of what the item is to act on. */
export const MIN_CONFIDENCE = 60;

const cents = (n: number) => Math.round(n * 100) / 100;

export function median(values: number[]): number {
  if (values.length === 0) return 0;
  const s = [...values].sort((a, b) => a - b);
  const mid = Math.floor(s.length / 2);
  return s.length % 2 ? s[mid] : (s[mid - 1] + s[mid]) / 2;
}

/** Whole dollars from $10 up, half dollars below. */
export function roundPrice(n: number): number {
  if (n <= 0) return 0;
  return n < 10 ? Math.max(0.5, Math.round(n * 2) / 2) : Math.round(n);
}

function fromPrices(
  basis: PriceBasis,
  { prices, sameItem }: { prices: number[]; sameItem: boolean }
): Valuation {
  const s = [...prices].sort((a, b) => a - b);
  const mid = median(s);
  // With a handful of prices the top one is the ceiling. With more, the upper
  // quarter ignores a single freak sale.
  const top = s.length >= 4 ? s[Math.floor((s.length - 1) * 0.75)] : s[s.length - 1];
  return {
    basis,
    count: s.length,
    sameItem,
    low: s[0],
    high: s[s.length - 1],
    prices: {
      quick: roundPrice(mid * 0.85),
      fair: roundPrice(mid),
      high: Math.max(roundPrice(mid), roundPrice(top)),
    },
  };
}

/** Lookalikes only count when no price for the item itself was found. */
function closest(comps: Comp[]): { prices: number[]; sameItem: boolean } {
  const same = comps.filter((c) => c.match === 'same');
  return { prices: (same.length > 0 ? same : comps).map((c) => c.price), sameItem: same.length > 0 };
}

/** Uses only the strongest kind of evidence available; never blends kinds. */
export function valueItem(
  comps: Comp[],
  soldPrices: number[],
  estimate: Analysis['estimate']
): Valuation {
  if (soldPrices.length > 0) return fromPrices('your-sales', { prices: soldPrices, sameItem: true });
  const sourced = comps.filter((c) => c.sourced);
  const sold = sourced.filter((c) => c.kind === 'sold');
  if (sold.length > 0) return fromPrices('web-sales', closest(sold));
  if (sourced.length > 0) return fromPrices('web-prices', closest(sourced));
  const { low, high } = estimate;
  const mid = (low + high) / 2;
  return {
    basis: 'estimate',
    count: 0,
    sameItem: false,
    low,
    high,
    prices: { quick: roundPrice(low), fair: roundPrice(mid), high: roundPrice(high) },
  };
}

/** `orderTotal` is item price plus any shipping the buyer pays. */
export function ebayFees(orderTotal: number, category: CategoryId): number {
  if (orderTotal <= 0) return 0;
  const base = Math.min(orderTotal, FEE_TIER_LIMIT) * FEE_RATE[category];
  const above = Math.max(0, orderTotal - FEE_TIER_LIMIT) * FEE_RATE_ABOVE;
  return cents(base + above + (orderTotal > 10 ? 0.4 : 0.3));
}

/** Assumes the buyer pays shipping at cost, so shipping only adds to the fee. */
export function profitFor(
  salePrice: number,
  cost: number,
  shipping: number,
  category: CategoryId
): Profit {
  const fees = ebayFees(salePrice + shipping, category);
  return { salePrice, fees, shipping, cost, profit: cents(salePrice - fees - cost) };
}

export function judgeBuy(
  askingPrice: number,
  valuation: Valuation,
  shipping: number,
  category: CategoryId,
  confidence: number
): Verdict {
  const sale = valuation.prices.fair;
  const beforeCost = profitFor(sale, 0, shipping, category).profit;
  const maxBuy = Math.max(0, cents(beforeCost - sale * TARGET_MARGIN));
  const expectedProfit = cents(beforeCost - askingPrice);

  let action: VerdictAction = 'PASS';
  if (sale > 0 && askingPrice <= maxBuy) action = 'BUY';
  else if (sale > 0 && expectedProfit >= sale * MIN_MARGIN) action = 'MAYBE';

  let heldBack: Verdict['heldBack'] = null;
  if (action === 'BUY') {
    // Prices the user typed in come from listings they matched by eye, so they
    // count even when the model isn't sure what the item is.
    if (valuation.basis === 'web-sales') {
      heldBack = confidence < MIN_CONFIDENCE || !valuation.sameItem ? 'unsure' : null;
    } else if (valuation.basis !== 'your-sales') {
      heldBack = 'unproven';
    }
  }
  return { action: heldBack ? 'MAYBE' : action, maxBuy, expectedProfit, heldBack };
}

/** Reads "24.99", "$24.99" or "1,250". Returns null for anything else. */
export function parsePrice(input: string): number | null {
  const clean = input.trim().replace(/^\$/, '').replace(/,/g, '');
  if (!/^\d+(\.\d{1,2})?$/.test(clean)) return null;
  const n = Number(clean);
  return n > 0 && n < 1_000_000 ? n : null;
}

export function money(n: number | null | undefined): string {
  if (n == null || !Number.isFinite(n)) return '—';
  const whole = Number.isInteger(n) || Math.abs(n) >= 100;
  return n.toLocaleString('en-US', {
    style: 'currency',
    currency: 'USD',
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  });
}
