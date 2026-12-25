import { NextResponse } from 'next/server';
import { serverConfig } from '@/lib/server/config';
import { UserFacingError, errorResponse } from '@/lib/server/errors';
import { PER_DAY, PER_MINUTE, createLimiter } from '@/lib/server/rate-limit';
import { editRequestSchema, readBody } from '@/lib/server/request';
import { requireSession } from '@/lib/server/session';
import { replaceBackground } from '@/lib/server/xai';

export const runtime = 'nodejs';
export const maxDuration = 90;

const allow = createLimiter();

export async function POST(req: Request) {
  try {
    const session = await requireSession();
    const body = await readBody(req, editRequestSchema);
    // The daily cap is shared, because entering the code again starts a new session.
    const allowed =
      allow(session, [{ windowMs: PER_MINUTE, max: 6 }]) &&
      allow('everyone', [{ windowMs: PER_DAY, max: serverConfig().editsPerDay }]);
    if (!allowed) {
      throw new UserFacingError('rate_limited', 'Too many photo edits. Wait a minute, then try again.');
    }
    return NextResponse.json(await replaceBackground(body.image, body.itemName, body.background));
  } catch (e) {
    return errorResponse(e);
  }
}
