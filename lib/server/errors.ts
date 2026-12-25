import 'server-only';
import { NextResponse } from 'next/server';
import type { ApiError, ApiErrorCode } from '../types';

const STATUS: Record<ApiErrorCode, number> = {
  bad_request: 400,
  signed_out: 401,
  not_allowed: 403,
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

export function errorResponse(e: unknown): NextResponse<ApiError> {
  if (e instanceof UserFacingError) {
    return NextResponse.json({ code: e.code, error: e.message }, { status: STATUS[e.code] });
  }
  console.error('[flipscanner] unexpected error', e);
  return NextResponse.json(
    { code: 'provider_error', error: 'Something went wrong on the server. Try again.' },
    { status: 500 }
  );
}
