import { NextResponse } from 'next/server';
import { serverConfig } from '@/lib/server/config';
import { UserFacingError, errorResponse } from '@/lib/server/errors';
import { requireUser } from '@/lib/server/guard';
import { createLimiter } from '@/lib/server/rate-limit';
import { analyzeRequestSchema, readBody } from '@/lib/server/request';
import { analyzeItem } from '@/lib/server/xai';

export const runtime = 'nodejs';
/** Search attempt plus fallback. Needs Fluid compute on Vercel, the default for new projects. */
export const maxDuration = 180;

const allow = createLimiter(12);

export async function POST(req: Request) {
  try {
    const userId = await requireUser();
    const body = await readBody(req, analyzeRequestSchema);
    if (!allow(userId, serverConfig().scansPerDay)) {
      throw new UserFacingError('rate_limited', 'Too many scans. Wait a minute, then try again.');
    }
    return NextResponse.json(await analyzeItem(body));
  } catch (e) {
    return errorResponse(e);
  }
}
