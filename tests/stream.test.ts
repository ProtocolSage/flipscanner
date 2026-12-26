import { describe, expect, it } from 'vitest';
import { completedFields } from '@/lib/partial-json';
import { StreamIdleError, readEvents } from '@/lib/sse';

const bytes = (text: string) => new TextEncoder().encode(text);

function streamOf(chunks: Uint8Array[], { close = true } = {}) {
  let cancelled = false;
  const body = new ReadableStream<Uint8Array>({
    start(c) {
      for (const chunk of chunks) c.enqueue(chunk);
      if (close) c.close();
    },
    cancel() {
      cancelled = true;
    },
  });
  return { body, wasCancelled: () => cancelled };
}

async function collect(chunks: Uint8Array[]) {
  const out: unknown[] = [];
  for await (const e of readEvents(streamOf(chunks).body)) out.push(e);
  return out;
}

describe('readEvents', () => {
  it('reads the same events however the bytes are cut up', async () => {
    const all = bytes('data: {"a":"café ✌🏿"}\n\n: still working\n\nevent: x\r\ndata: {"b":2}\r\n\r\ndata: [DONE]\n\n');
    for (const size of [1, 2, 3, 7, 1000]) {
      const chunks = [];
      for (let i = 0; i < all.length; i += size) chunks.push(all.slice(i, i + size));
      expect(await collect(chunks)).toEqual([{ a: 'café ✌🏿' }, { b: 2 }]);
    }
  });
  it('keeps a last event that has no blank line after it', async () => {
    expect(await collect([bytes('data: {"a":1}\n\ndata: {"b":2}')])).toEqual([{ a: 1 }, { b: 2 }]);
  });
  it('gives up on a silent connection and lets go of it', async () => {
    const { body, wasCancelled } = streamOf([bytes('data: {"a":1}\n\n')], { close: false });
    const seen: unknown[] = [];
    await expect(async () => {
      for await (const e of readEvents(body, 20)) seen.push(e);
    }).rejects.toBeInstanceOf(StreamIdleError);
    expect(seen).toEqual([{ a: 1 }]);
    expect(wasCancelled()).toBe(true);
  });
  it('lets go of the connection when the reader stops early', async () => {
    const { body, wasCancelled } = streamOf([bytes('data: {"a":1}\n\n')], { close: false });
    for await (const e of readEvents(body)) if (e) break;
    expect(wasCancelled()).toBe(true);
  });
});

describe('completedFields', () => {
  const full = '{"item":{"name":"Bear, \\"Rose\\" {1997}","tags":["a,b"]},"category":"beanie","query":"bear 1997","rest":{"x":1}}';
  it('never returns a field that is still being written', () => {
    const done = JSON.parse(full);
    for (let i = 0; i <= full.length; i++) {
      for (const [key, value] of Object.entries(completedFields(full.slice(0, i)))) expect(value).toEqual(done[key]);
    }
  });
  it('returns each field as soon as the next one starts', () => {
    expect(Object.keys(completedFields(full.slice(0, full.indexOf('"rest"'))))).toEqual(['item', 'category', 'query']);
    expect(completedFields('{"item":{"name":"Be')).toEqual({});
  });
});
