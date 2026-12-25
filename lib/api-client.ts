import type { AnalyzeRequest, AnalyzeResponse, ApiError } from './types';

export class ApiFailure extends Error {
  constructor(
    readonly code: ApiError['code'] | 'offline',
    message: string
  ) {
    super(message);
  }
}

async function postJson<T>(url: string, body: unknown, signal?: AbortSignal): Promise<T> {
  let res: Response;
  try {
    res = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
  } catch {
    throw new ApiFailure('offline', 'The connection dropped. Check your signal, then try again.');
  }
  if (res.ok) return (await res.json()) as T;
  if (res.status === 413) {
    throw new ApiFailure('bad_request', 'The photos are too large. Use fewer photos.');
  }
  const err = (await res.json().catch(() => null)) as ApiError | null;
  throw new ApiFailure(err?.code ?? 'provider_error', err?.error ?? 'The scan failed. Try again.');
}

export const requestAnalysis = (body: AnalyzeRequest, signal?: AbortSignal) =>
  postJson<AnalyzeResponse>('/api/analyze', body, signal);

export const requestBackground = (body: {
  image: { data: string; mediaType: string };
  itemName: string;
  background?: string;
}) => postJson<{ image: string; costUsd: number | null }>('/api/enhance-backgrounds', body);

export const requestUnlock = (code: string) => postJson<{ ok: true }>('/api/session', { code });

export async function requestLock(): Promise<void> {
  await fetch('/api/session', { method: 'DELETE' }).catch(() => undefined);
}
