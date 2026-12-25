import { NextResponse } from 'next/server';
import { serverConfig } from '@/lib/server/config';
import { UserFacingError, errorResponse } from '@/lib/server/errors';
import { PER_DAY, PER_MINUTE, createLimiter } from '@/lib/server/rate-limit';
import { analyzeRequestSchema, readBody } from '@/lib/server/request';
import { requireSession } from '@/lib/server/session';
import { analyzeItem } from '@/lib/server/xai';

export const runtime = 'nodejs';
/** Search attempt plus fallback. Needs Fluid compute on Vercel, the default for new projects. */
export const maxDuration = 180;

const allow = createLimiter();

export async function POST(req: Request) {
  try {
    const session = await requireSession();
    const body = await readBody(req, analyzeRequestSchema);
    // The daily cap is shared, because entering the code again starts a new session.
    const allowed =
      allow(session, [{ windowMs: PER_MINUTE, max: 12 }]) &&
      allow('everyone', [{ windowMs: PER_DAY, max: serverConfig().scansPerDay }]);
    if (!allowed) {
      throw new UserFacingError('rate_limited', 'Too many scans. Wait a minute, then try again.');
    }
    return NextResponse.json(await analyzeItem(body));
  } catch (e) {
    return errorResponse(e);
  }
}
