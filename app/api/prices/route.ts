import { serverConfig } from '@/lib/server/config';
import { UserFacingError, errorResponse } from '@/lib/server/errors';
import { PER_DAY, PER_MINUTE, createLimiter } from '@/lib/server/rate-limit';
import { priceRequestSchema, readBody } from '@/lib/server/request';
import { findPrices } from '@/lib/server/scan';
import { requireSession } from '@/lib/server/session';
import { streamEvents } from '@/lib/server/stream';
import type { PriceNews, PriceResult, StreamEvent } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 100;

const allow = createLimiter();

/** Searches the web for real prices of an item a scan has named. */
export async function POST(req: Request) {
  try {
    const session = await requireSession();
    const body = await readBody(req, priceRequestSchema, 'The item to price is missing.');
    const allowed =
      allow(session, [{ windowMs: PER_MINUTE, max: 12 }]) &&
      allow('everyone', [{ windowMs: PER_DAY, max: serverConfig().scansPerDay }]);
    if (!allowed) {
      throw new UserFacingError('rate_limited', 'Too many price checks. Wait a minute, then try again.');
    }
    return streamEvents<StreamEvent<PriceNews, PriceResult>>(async (send, signal) => {
      send({ type: 'done', result: await findPrices(body, send, signal) });
    });
  } catch (e) {
    return errorResponse(e);
  }
}
