import 'server-only';
import { describeError } from './errors';

const BEAT_MS = 10_000;

/**
 * Answers with events as they happen. `work` sends news and its result; if it
 * fails, the failure goes out as the last event. A steady beat lets the phone
 * tell a slow answer from a dead connection. When the phone hangs up, `signal`
 * aborts so nothing more is spent.
 */
export function streamEvents<Event>(
  work: (send: (event: Event) => void, signal: AbortSignal) => Promise<void>
): Response {
  const hangup = new AbortController();
  const encoder = new TextEncoder();
  const body = new ReadableStream<Uint8Array>({
    async start(controller) {
      const write = (text: string) => {
        if (!hangup.signal.aborted) controller.enqueue(encoder.encode(text));
      };
      const beat = setInterval(() => write(': still working\n\n'), BEAT_MS);
      try {
        await work((event) => write(`data: ${JSON.stringify(event)}\n\n`), hangup.signal);
      } catch (e) {
        if (!hangup.signal.aborted) {
          write(`data: ${JSON.stringify({ type: 'error', ...describeError(e) })}\n\n`);
        }
      } finally {
        clearInterval(beat);
        if (!hangup.signal.aborted) controller.close();
      }
    },
    cancel() {
      hangup.abort();
    },
  });
  return new Response(body, {
    headers: {
      'Content-Type': 'text/event-stream; charset=utf-8',
      // no-transform stops a proxy from holding events back to compress them.
      'Cache-Control': 'no-store, no-transform',
    },
  });
}
