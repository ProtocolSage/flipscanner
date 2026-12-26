import 'server-only';
import { NextResponse } from 'next/server';
import type { ApiError, ApiErrorCode } from '../types';

const STATUS: Record<ApiErrorCode, number> = {
  bad_request: 400,
  locked: 401,
  wrong_code: 401,
  rate_limited: 429,
  not_configured: 500,
  provider_error: 502,
  provider_busy: 503,
  timeout: 504,
};

/** An error whose message is safe and useful to show the user. */
export class UserFacingError extends Error {
  constructor(
    readonly code: ApiErrorCode,
    message: string
  ) {
    super(message);
  }
}

/** What the user is told. Anything unexpected is logged and kept vague. */
export function describeError(e: unknown): ApiError {
  if (e instanceof UserFacingError) return { code: e.code, error: e.message };
  console.error('[flipscanner] unexpected error', e);
  return { code: 'provider_error', error: 'Something went wrong on the server. Try again.' };
}

export function errorResponse(e: unknown): NextResponse<ApiError> {
  const body = describeError(e);
  return NextResponse.json(body, { status: STATUS[body.code] });
}
