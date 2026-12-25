import { NextResponse } from 'next/server';
import { serverConfig } from '@/lib/server/config';
import { UserFacingError, errorResponse } from '@/lib/server/errors';
import { requireUser } from '@/lib/server/guard';
import { createLimiter } from '@/lib/server/rate-limit';
import { editRequestSchema, readBody } from '@/lib/server/request';
import { replaceBackground } from '@/lib/server/xai';

export const runtime = 'nodejs';
export const maxDuration = 90;

const allow = createLimiter(6);

export async function POST(req: Request) {
  try {
    const userId = await requireUser();
    const body = await readBody(req, editRequestSchema);
    if (!allow(userId, serverConfig().editsPerDay)) {
      throw new UserFacingError('rate_limited', 'Too many photo edits. Wait a minute, then try again.');
    }
    return NextResponse.json(await replaceBackground(body.image, body.itemName, body.background));
  } catch (e) {
    return errorResponse(e);
  }
}
