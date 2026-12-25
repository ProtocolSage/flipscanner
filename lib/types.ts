import type { Analysis, CategoryId, EbayCondition } from './analysis';
import type { Comp } from './evidence';

export interface AnalyzeRequest {
  images: { data: string; mediaType: string }[];
  categoryHint?: CategoryId;
  conditionHint?: string;
  note?: string;
}

export interface AnalyzeResponse {
  analysis: Omit<Analysis, 'comps'> & { comps: Comp[] };
  sources: string[];
  /** False when the web search failed and the result is the model's own guess. */
  searched: boolean;
  model: string;
  costUsd: number | null;
}

export type ApiErrorCode =
  | 'signed_out'
  | 'not_allowed'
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
  result: AnalyzeResponse;
  draft: ListingDraft;
}

export type ScanState =
  | { status: 'queued' }
  | { status: 'scanning'; startedAt: number }
  | { status: 'failed'; message: string }
  | ReadyState;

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
  /** The finished result, held while a rescan runs so a failure can't lose it. */
  previous?: ReadyState;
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
