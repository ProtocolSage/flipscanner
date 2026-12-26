import { serverConfig } from '@/lib/server/config';
import { UserFacingError, errorResponse } from '@/lib/server/errors';
import { PER_DAY, PER_MINUTE, createLimiter } from '@/lib/server/rate-limit';
import { analyzeRequestSchema, readBody } from '@/lib/server/request';
import { scanItem } from '@/lib/server/scan';
import { requireSession } from '@/lib/server/session';
import { streamEvents } from '@/lib/server/stream';
import type { ScanNews, ScanResult, StreamEvent } from '@/lib/types';

export const runtime = 'nodejs';
export const maxDuration = 100;

const allow = createLimiter();

/** Names the item and writes its listing. Sends news on the way. */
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
    return streamEvents<StreamEvent<ScanNews, ScanResult>>(async (send, signal) => {
      send({ type: 'done', result: await scanItem(body, send, signal) });
    });
  } catch (e) {
    return errorResponse(e);
  }
}
