/** Thrown when a stream goes quiet for longer than it should. */
export class StreamIdleError extends Error {}

function after(ms: number) {
  let timer: ReturnType<typeof setTimeout>;
  const promise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new StreamIdleError(`Nothing arrived for ${ms} ms`)), ms);
  });
  return { promise, clear: () => clearTimeout(timer) };
}

/**
 * Yields the JSON payload of each event in a server-sent-event stream. Used on
 * both hops: xAI to the server, and the server to the phone. With `idleMs`, any
 * byte, including a comment that only says the sender is alive, resets the clock.
 */
export async function* readEvents(
  body: ReadableStream<Uint8Array>,
  idleMs?: number
): AsyncGenerator<unknown, void, undefined> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for (;;) {
      const idle = idleMs ? after(idleMs) : null;
      const { done, value } = await (idle ? Promise.race([reader.read(), idle.promise]) : reader.read()).finally(
        () => idle?.clear()
      );
      buffer += done ? `${decoder.decode()}\n\n` : decoder.decode(value, { stream: true });
      const events = buffer.split(/\r?\n\r?\n/);
      buffer = events.pop() ?? '';
      for (const event of events) {
        const data = event
          .split(/\r?\n/)
          .filter((line) => line.startsWith('data:'))
          .map((line) => line.slice(5).trimStart())
          .join('\n');
        if (data && data !== '[DONE]') yield JSON.parse(data);
      }
      if (done) return;
    }
  } finally {
    void reader.cancel().catch(() => undefined);
  }
}
