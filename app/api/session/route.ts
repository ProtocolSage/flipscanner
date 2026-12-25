import { NextResponse } from 'next/server';
import { UserFacingError, errorResponse } from '@/lib/server/errors';
import { createLimiter } from '@/lib/server/rate-limit';
import { readBody, sessionRequestSchema } from '@/lib/server/request';
import { closeSession, openSession } from '@/lib/server/session';

export const runtime = 'nodejs';

const TEN_MINUTES = 10 * 60_000;
const allow = createLimiter();

export async function POST(req: Request) {
  try {
    const { code } = await readBody(req, sessionRequestSchema, 'Enter the access code.');
    // Vercel sets this header itself, so a caller can't choose its own address.
    const address = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown';
    const allowed =
      allow(`ip:${address}`, [{ windowMs: TEN_MINUTES, max: 8 }]) &&
      allow('everyone', [{ windowMs: TEN_MINUTES, max: 60 }]);
    if (!allowed) {
      throw new UserFacingError('rate_limited', 'Too many tries. Wait ten minutes, then try again.');
    }
    if (!(await openSession(code))) {
      throw new UserFacingError('wrong_code', "That code isn't right. Check it and try again.");
    }
    return NextResponse.json({ ok: true });
  } catch (e) {
    return errorResponse(e);
  }
}

export async function DELETE() {
  await closeSession();
  return NextResponse.json({ ok: true });
}
