import { StreamIdleError, readEvents } from './sse';
import type {
  AnalyzeRequest,
  ApiError,
  PriceNews,
  PriceRequest,
  PriceResult,
  ScanNews,
  ScanResult,
  StreamEvent,
} from './types';

/** The server sends a sign of life every 10 seconds, so three missed ones mean it's gone. */
const IDLE_MS = 30_000;

export class ApiFailure extends Error {
  constructor(
    readonly code: ApiError['code'] | 'offline',
    message: string
  ) {
    super(message);
  }
}

const dropped = () => new ApiFailure('offline', 'The connection dropped. Check your signal, then try again.');

async function post(url: string, body: unknown, signal?: AbortSignal): Promise<Response> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
  } catch {
    throw dropped();
  }
  if (res.ok) return res;
  if (res.status === 413) {
    throw new ApiFailure('bad_request', 'The photos are too large. Use fewer photos.');
  }
  const err = (await res.json().catch(() => null)) as ApiError | null;
  throw new ApiFailure(err?.code ?? 'provider_error', err?.error ?? 'Something went wrong. Try again.');
}

/** Passes news along as it arrives and returns the result at the end. */
async function follow<News extends { type: string }, Result>(
  url: string,
  body: unknown,
  onNews: (news: News) => void,
  signal: AbortSignal
): Promise<Result> {
  const res = await post(url, body, signal);
  if (!res.body) throw dropped();
  try {
    for await (const raw of readEvents(res.body, IDLE_MS)) {
      const event = raw as StreamEvent<News, Result>;
      if ('result' in event) return event.result;
      if ('error' in event) throw new ApiFailure(event.code, event.error);
      onNews(event);
    }
  } catch (e) {
    if (e instanceof ApiFailure) throw e;
    if (!(e instanceof StreamIdleError)) console.warn('The stream broke off', e);
  }
  throw dropped();
}

let lastHidden = 0;
if (typeof document !== 'undefined') {
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) lastHidden = Date.now();
  });
}

/**
 * Phones cut the connection when the user switches apps or locks the screen.
 * That isn't a failure worth showing, so ask once more when they come back.
 */
async function resuming<T>(ask: () => Promise<T>, signal: AbortSignal): Promise<T> {
  const started = Date.now();
  try {
    return await ask();
  } catch (e) {
    const cutByPhone = e instanceof ApiFailure && e.code === 'offline' && lastHidden >= started;
    if (!cutByPhone || signal.aborted) throw e;
    if (document.hidden) {
      await new Promise<void>((resolve) =>
        document.addEventListener('visibilitychange', () => resolve(), { once: true })
      );
    }
    return ask();
  }
}

export const requestScan = (body: AnalyzeRequest, onNews: (news: ScanNews) => void, signal: AbortSignal) =>
  resuming(() => follow<ScanNews, ScanResult>('/api/analyze', body, onNews, signal), signal);

export const requestPrices = (body: PriceRequest, onNews: (news: PriceNews) => void, signal: AbortSignal) =>
  resuming(() => follow<PriceNews, PriceResult>('/api/prices', body, onNews, signal), signal);

export async function requestBackground(body: {
  images: AnalyzeRequest['images'];
  itemName: string;
}): Promise<{ image: string; costUsd: number | null }> {
  return (await post('/api/enhance-backgrounds', body)).json();
}

export async function requestUnlock(code: string): Promise<void> {
  await post('/api/session', { code });
}

export async function requestLock(): Promise<void> {
  await fetch('/api/session', { method: 'DELETE' }).catch(() => undefined);
}
