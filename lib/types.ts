import type { Analysis, CategoryId, EbayCondition, Identified } from './analysis';
import type { Comp } from './evidence';

export interface AnalyzeRequest {
  images: { data: string; mediaType: string }[];
  categoryHint?: CategoryId;
  conditionHint?: string;
  note?: string;
  /** Use the careful model. Slower, for items the quick one wasn't sure of. */
  closer?: boolean;
}

/** The item is already named, so the price search needs words, not photos. */
export interface PriceRequest extends Identified {
  conditionHint?: string;
  note?: string;
}

export interface ScanResult {
  analysis: Analysis;
  model: string;
  closer?: boolean;
  costUsd: number | null;
}

export interface PriceResult {
  comps: Comp[];
  costUsd: number | null;
}

export type ApiErrorCode =
  | 'locked'
  | 'wrong_code'
  | 'rate_limited'
  | 'bad_request'
  | 'not_configured'
  | 'provider_busy'
  | 'provider_error'
  | 'timeout';

export interface ApiError {
  code: ApiErrorCode;
  error: string;
}

/** News from a scan while it runs. */
export type ScanNews = { type: 'looking' } | { type: 'identified'; item: Identified };
export type PriceNews = { type: 'searching'; query: string } | { type: 'reading'; site: string };

/** Everything a route can send: news, then exactly one ending. */
export type StreamEvent<News, Result> =
  | News
  | { type: 'done'; result: Result }
  | ({ type: 'error' } & ApiError);

export interface ScanRequest {
  askingPrice: number | null;
  categoryHint: CategoryId | null;
  conditionHint: string | null;
  note: string;
}

export interface ListingDraft {
  title: string;
  description: string;
  condition: EbayCondition;
  price: number;
}

export interface ReadyState {
  status: 'ready';
  result: ScanResult;
  draft: ListingDraft;
}

export type ScanState =
  | { status: 'queued'; closer?: boolean }
  /** `name` appears as soon as the item is identified, before the listing is written. */
  | { status: 'scanning'; startedAt: number; name?: string }
  | { status: 'failed'; message: string }
  | ReadyState;

/** Runs on its own, so a slow search never holds up the item. */
export type PriceCheck =
  | { status: 'checking'; startedAt: number }
  | { status: 'done'; result: PriceResult }
  | { status: 'failed'; message: string };

export interface ScanRecord {
  id: string;
  createdAt: number;
  /** Small image for lists. Full photos are stored apart, see PhotoSet. */
  thumb: Blob | null;
  request: ScanRequest;
  /** Sold prices the user read on eBay themselves. */
  soldPrices: number[];
  listed: boolean;
  /** True for records made before prices were checked against sources. */
  legacy?: boolean;
  state: ScanState;
  /** Missing until the item is named, and on items from the first version. */
  prices?: PriceCheck;
  /** The finished result, held while a rescan runs so a failure can't lose it. */
  previous?: { state: ReadyState; prices?: PriceCheck };
  rescanError?: string;
}

/** Stored apart from the record so lists stay fast with hundreds of items. */
export interface PhotoSet {
  id: string;
  originals: Blob[];
  /** AI-edited copies. Kept apart so they are never mistaken for real photos. */
  edited: Blob[];
}

export type ReadyScan = ScanRecord & { state: ReadyState };

export const isReady = (s: ScanRecord): s is ReadyScan => s.state.status === 'ready';

/** Still spending time or money: worth keeping the screen on for. */
export const isWorking = (s: ScanRecord): boolean =>
  s.state.status === 'queued' || s.state.status === 'scanning' || s.prices?.status === 'checking';
