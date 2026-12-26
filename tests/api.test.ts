import { beforeEach, describe, expect, it, vi } from 'vitest';
import { readEvents } from '@/lib/sse';
import { makeAnalysis } from './fixtures';

const CODE = 'purple-bear-1997';

/** Stands in for the browser's cookie store. */
const jar = vi.hoisted(() => new Map<string, string>());
vi.mock('next/headers', () => ({
  cookies: async () => ({
    get: (name: string) => (jar.has(name) ? { value: jar.get(name) } : undefined),
    set: (name: string, value: string) => void jar.set(name, value),
    delete: (name: string) => void jar.delete(name),
  }),
}));

async function unlock(code: string, address = '1.1.1.1') {
  const { POST } = await import('@/app/api/session/route');
  const res = await POST(
    new Request('http://t.test/api/session', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-forwarded-for': address },
      body: JSON.stringify({ code }),
    })
  );
  return { status: res.status, json: await res.json() };
}

const IMAGE = { mediaType: 'image/jpeg', data: 'A'.repeat(200) };
const fetchMock = vi.fn<typeof fetch>();

type Item = Record<string, unknown>;
const message = (value: unknown, phase?: string): Item => ({
  type: 'message', id: `m-${phase}`, role: 'assistant', status: 'completed', ...(phase && { phase }),
  content: [{ type: 'output_text', text: typeof value === 'string' ? value : JSON.stringify(value), annotations: [] }],
});
const search = (action: Item): Item => ({ type: 'web_search_call', id: 'w', status: 'completed', action });

/** An xAI Responses stream, with the events its official SDK parses. */
function xaiStream(output: Item[], ending?: Item) {
  const events: Item[] = [{ type: 'response.created', response: { object: 'response', output: [] } }];
  output.forEach((item, i) => {
    events.push({ type: 'response.output_item.added', output_index: i, item: item.type === 'message' ? { ...item, content: [] } : item });
    if (item.type === 'message') {
      const text = (item.content as { text: string }[])[0].text;
      for (let at = 0; at < text.length; at += 25) {
        events.push({ type: 'response.output_text.delta', item_id: String(item.id), output_index: i, content_index: 0, delta: text.slice(at, at + 25) });
      }
    }
    events.push({ type: 'response.output_item.done', output_index: i, item });
  });
  events.push(ending ?? {
    type: 'response.completed',
    response: { object: 'response', status: 'completed', output, usage: { input_tokens: 1, output_tokens: 1, cost_in_usd_ticks: 520_000_000 } },
  });
  return new Response(events.map((e) => `event: ${e.type}\ndata: ${JSON.stringify(e)}\n\n`).join(''), { headers: { 'content-type': 'text/event-stream' } });
}

const ROUTES = {
  analyze: () => import('@/app/api/analyze/route'),
  prices: () => import('@/app/api/prices/route'),
  'enhance-backgrounds': () => import('@/app/api/enhance-backgrounds/route'),
};
type Path = keyof typeof ROUTES;
type Reply = { status: number; json: Record<string, never>; news: Record<string, unknown>[] };

/** Calls a route. For a stream, `json` is its last event and `news` is everything before it. */
async function call(body: unknown, init: { path?: Path; type?: string } = {}): Promise<Reply> {
  const { POST } = await ROUTES[init.path ?? 'analyze']();
  const res = await POST(
    new Request('http://t.test/api', {
      method: 'POST',
      headers: { 'content-type': init.type ?? 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
  );
  if (!res.headers.get('content-type')?.includes('event-stream') || !res.body) {
    return { status: res.status, json: await res.json(), news: [] };
  }
  const events: Record<string, never>[] = [];
  for await (const e of readEvents(res.body)) events.push(e as Record<string, never>);
  return { status: res.status, json: events.at(-1) ?? {}, news: events.slice(0, -1) };
}
const sent = (i: number) => JSON.parse(String(fetchMock.mock.calls[i][1]?.body));

beforeEach(async () => {
  vi.resetModules();
  jar.clear();
  vi.stubEnv('ACCESS_CODE', CODE);
  vi.stubEnv('XAI_API_KEY', 'secret-key');
  fetchMock.mockReset();
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'error').mockImplementation(() => undefined);
  vi.spyOn(console, 'log').mockImplementation(() => undefined);
  await unlock(CODE);
});

describe('who can spend money', () => {
  it.each(['analyze', 'prices', 'enhance-backgrounds'] as const)('%s turns away a locked caller before calling xAI', async (path) => {
    jar.clear();
    const { status, json } = await call({ images: [IMAGE] }, { path });
    expect([status, json.code]).toEqual([401, 'locked']);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('rejects a forged, altered or expired session', async () => {
    const { createToken, readToken } = await import('@/lib/server/session');
    const good = createToken(CODE, 1000);
    const [expires, id, signature] = good.split('.');
    expect(readToken(good, CODE, 2000)).toBe(id);
    expect(readToken(`${Number(expires) + 1e12}.${id}.${signature}`, CODE, 2000)).toBeNull();
    expect(readToken(`${expires}.someone-else.${signature}`, CODE, 2000)).toBeNull();
    expect(readToken(createToken('another-code', 1000), CODE, 2000)).toBeNull();
    expect(readToken(good, CODE, Number(expires) + 1)).toBeNull();
    for (const junk of [undefined, '', 'a', '..', `${good}.x`]) expect(readToken(junk, CODE, 2000)).toBeNull();
  });
  it('locks every device out when the code changes', async () => {
    vi.stubEnv('ACCESS_CODE', 'a-brand-new-code');
    expect((await call({ images: [IMAGE] })).status).toBe(401);
  });
  it('stays shut when no code, or a short one, is set', async () => {
    for (const code of ['', 'short']) {
      vi.stubEnv('ACCESS_CODE', code);
      expect((await call({ images: [IMAGE] })).json.code).toBe('not_configured');
      expect((await unlock(code || 'x')).json.code).toBe('not_configured');
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('refuses a wrong code and sets no session', async () => {
    jar.clear();
    expect((await unlock('purple-bear-1998')).json.code).toBe('wrong_code');
    expect(jar.size).toBe(0);
  });
  it('stops code guessing, even once the guess is right', async () => {
    const codes = [];
    for (let i = 0; i < 9; i++) codes.push((await unlock(`guess-number-${i}`, '6.6.6.6')).status);
    expect(codes.at(-1)).toBe(429);
    expect((await unlock(CODE, '6.6.6.6')).status).toBe(429);
    expect((await unlock(CODE, '7.7.7.7')).status).toBe(200);
  });
  it('counts the daily cap across sessions, so entering the code again does not reset it', async () => {
    vi.stubEnv('SCANS_PER_DAY', '2');
    fetchMock.mockImplementation(async () => new Response('{}', { status: 500 }));
    const statuses = [];
    for (let i = 0; i < 3; i++) {
      await unlock(CODE, `9.9.9.${i}`);
      statuses.push((await call({ images: [IMAGE] })).status);
    }
    expect(statuses[1]).not.toBe(429);
    expect(statuses[2]).toBe(429);
  });
  it('stops a runaway loop', async () => {
    fetchMock.mockImplementation(async () => xaiStream([message(makeAnalysis())]));
    const codes = [];
    for (let i = 0; i < 13; i++) codes.push((await call({ images: [IMAGE] })).status);
    expect(codes.slice(0, 12).every((c) => c === 200)).toBe(true);
    expect(codes[12]).toBe(429);
  });
  it('honors the daily limit', async () => {
    vi.stubEnv('SCANS_PER_DAY', '1');
    fetchMock.mockImplementation(async () => xaiStream([message(makeAnalysis())]));
    expect((await call({ images: [IMAGE] })).status).toBe(200);
    expect((await call({ images: [IMAGE] })).status).toBe(429);
  });
});

describe('bad input', () => {
  it.each([
    ['no photos', { images: [] }],
    ['five photos', { images: Array(5).fill(IMAGE) }],
    ['an SVG', { images: [{ ...IMAGE, mediaType: 'image/svg+xml' }] }],
    ['data that is not base64', { images: [{ ...IMAGE, data: '<script>'.repeat(30) }] }],
    ['broken JSON', '{'],
    ['an oversized body', { images: [{ ...IMAGE, data: 'A'.repeat(4_600_000) }] }],
  ])('rejects %s', async (_name, body) => {
    expect((await call(body)).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('rejects a form post from another site', async () => {
    expect((await call({ images: [IMAGE] }, { type: 'text/plain' })).status).toBe(400);
  });
});

describe('a scan', () => {
  it('asks the quick model for the schema without thinking first, and does not store photos at xAI', async () => {
    fetchMock.mockResolvedValue(xaiStream([message(makeAnalysis())]));
    const { json } = await call({ images: [IMAGE, IMAGE], note: 'plays clean' });
    const body = sent(0);
    expect(body).toMatchObject({ model: 'grok-4.3', stream: true, store: false, reasoning: { effort: 'none' } });
    expect(body.tools).toBeUndefined();
    expect(body.text.format).toMatchObject({ type: 'json_schema', strict: true });
    expect(body.text.format.schema.additionalProperties).toBe(false);
    expect(body.input[1].content.filter((c: { type: string }) => c.type === 'input_image')).toHaveLength(2);
    expect(json).toMatchObject({ type: 'done', result: { model: 'grok-4.3', closer: false, costUsd: 0.052 } });
  });

  it('asks the careful model when the user wants a closer look', async () => {
    fetchMock.mockResolvedValue(xaiStream([message(makeAnalysis())]));
    const { json } = await call({ images: [IMAGE], closer: true });
    expect(sent(0)).toMatchObject({ model: 'grok-4.7', reasoning: { effort: 'low' } });
    expect(json.result).toMatchObject({ closer: true });
  });

  it('names the item before the listing is written', async () => {
    fetchMock.mockResolvedValue(xaiStream([message(makeAnalysis())]));
    const { news } = await call({ images: [IMAGE] });
    expect(news.map((n) => n.type)).toEqual(['looking', 'identified']);
    expect(news[1].item).toMatchObject({ identification: { name: 'Ty Princess the Bear' }, category: 'beanie', searchQuery: 'Ty Beanie Baby Princess Bear 1997 PVC' });
  });

  it.each([
    ['a server error twice', async () => new Response('boom', { status: 500 }), 'provider_error'],
    ['cut-off JSON', async () => xaiStream([message('{"identification":')]), 'provider_error'],
    ['the wrong shape', async () => xaiStream([message({ hello: 'world' })]), 'provider_error'],
    ['nothing at all', async () => xaiStream([]), 'provider_error'],
    ['a failure partway', async () => xaiStream([], { type: 'response.failed', response: { error: { message: 'overloaded' } } }), 'provider_error'],
    ['a dropped connection', async () => { throw new TypeError('fetch failed'); }, 'provider_error'],
    ['silence', async () => { throw new DOMException('too slow', 'TimeoutError'); }, 'timeout'],
  ])('reports %s as the last event', async (_name, reply, code) => {
    fetchMock.mockImplementation(reply);
    const { json } = await call({ images: [IMAGE] });
    expect(json).toMatchObject({ type: 'error', code });
    expect(json.error).not.toMatch(/boom|overloaded|fetch failed/);
  });

  it('tries once more when xAI is overloaded', async () => {
    fetchMock.mockResolvedValueOnce(new Response('', { status: 503 })).mockResolvedValueOnce(xaiStream([message(makeAnalysis())]));
    expect((await call({ images: [IMAGE] })).json.type).toBe('done');
  });

  it('does not pay for a second try when the key is bad or the account is limited', async () => {
    fetchMock.mockResolvedValueOnce(new Response('secret detail', { status: 403 }));
    const denied = await call({ images: [IMAGE] });
    expect(denied.json.code).toBe('not_configured');
    expect(JSON.stringify(denied.json)).not.toContain('secret');
    fetchMock.mockResolvedValueOnce(new Response('', { status: 429 }));
    expect((await call({ images: [IMAGE] })).json.code).toBe('provider_busy');
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });

  it('stops paying when the phone hangs up', async () => {
    let signal: AbortSignal | undefined;
    fetchMock.mockImplementation(async (_url, init) => {
      signal = init?.signal ?? undefined;
      return new Response(new ReadableStream({ start(c) { c.enqueue(new TextEncoder().encode('data: {"type":"response.created"}\n\n')); } }));
    });
    const { POST } = await ROUTES.analyze();
    const res = await POST(new Request('http://t.test/api', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ images: [IMAGE] }) }));
    const reader = res.body!.getReader();
    await reader.read();
    await reader.cancel();
    expect(signal?.aborted).toBe(true);
  });
});

describe('a price search', () => {
  const { identification, category, searchQuery } = makeAnalysis();
  const ITEM = { identification, category, searchQuery };
  const comp = (url: string) => ({ title: 'x', price: 900, kind: 'sold' as const, differs: null, source: 's', url, date: null });
  const prices = (body: unknown = ITEM) => call(body, { path: 'prices' });

  it('is not thrown off by narration, which once made a good answer unreadable', async () => {
    fetchMock.mockResolvedValue(
      xaiStream([
        message("I'll search for recent sales of this bear.", 'commentary'),
        search({ type: 'search', query: 'princess bear 1997 sold', sources: [{ type: 'url', url: 'https://worthpoint.com/item/real' }] }),
        message('Let me open that page.', 'commentary'),
        message({ comps: [comp('https://worthpoint.com/item/real')] }, 'final_answer'),
        message('', 'final_answer'),
      ])
    );
    const { json } = await prices();
    expect(json).toMatchObject({ type: 'done', result: { comps: [{ price: 900, sourced: true }] } });
  });

  it('reads the answer when messages carry no labels', async () => {
    fetchMock.mockResolvedValue(xaiStream([{ ...message('Searching now.'), id: 'm1' }, { ...message({ comps: [] }), id: 'm2' }]));
    expect((await prices()).json).toMatchObject({ type: 'done', result: { comps: [] } });
  });

  it('says what it is searching and reading', async () => {
    fetchMock.mockResolvedValue(
      xaiStream([search({ type: 'search', query: 'princess bear sold' }), search({ type: 'open_page', url: 'https://www.worthpoint.com/item/1' }), message({ comps: [] })])
    );
    const { news } = await prices();
    expect(news).toContainEqual({ type: 'searching', query: 'princess bear sold' });
    expect(news).toContainEqual({ type: 'reading', site: 'worthpoint.com' });
  });

  it('marks a price as unsourced when its page was never opened', async () => {
    fetchMock.mockResolvedValue(
      xaiStream([search({ type: 'open_page', url: 'https://www.worthpoint.com/item/real' }), message({ comps: [comp('https://worthpoint.com/item/real'), comp('https://worthpoint.com/item/made-up')] })])
    );
    const { json } = await prices();
    const { comps } = json.result as { comps: { sourced: boolean }[] };
    expect(comps.map((c) => c.sourced)).toEqual([true, false]);
  });

  it('checks a claimed difference against what the item is known to be', async () => {
    const url = 'https://worthpoint.com/item/1';
    const claims = [{ in: 'color', page: 'pink' }, { in: 'color', page: 'light purple' }, null];
    fetchMock.mockResolvedValue(xaiStream([search({ type: 'open_page', url }), message({ comps: claims.map((differs) => ({ ...comp(url), differs })) })]));
    const { json } = await prices();
    const { comps } = json.result as { comps: { differs: string }[] };
    expect(comps.map((c) => c.differs)).toEqual(['pink, not purple', '', '']);
  });

  it('sends words, not photos, and caps the rounds of searching', async () => {
    fetchMock.mockResolvedValue(xaiStream([message({ comps: [] })]));
    await prices({ ...ITEM, note: 'creased tag' });
    expect(sent(0)).toMatchObject({ model: 'grok-4.3', reasoning: { effort: 'none' }, tools: [{ type: 'web_search' }], max_turns: 1 });
    expect(JSON.stringify(sent(0).input)).toContain('purple bear with a white rose');
    expect(JSON.stringify(sent(0).input)).toContain('creased tag');
    expect(JSON.stringify(sent(0).input)).not.toContain('input_image');
  });

  it('rejects a request with no item', async () => {
    expect((await prices({ searchQuery: 'x' })).status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

it('edits one photo, shows the model the others, and returns the image itself', async () => {
  fetchMock.mockResolvedValue(Response.json({ data: [{ b64_json: 'abcd' }], usage: { cost_in_usd_ticks: 5e8 } }));
  const { json } = await call({ images: [IMAGE, IMAGE], itemName: 'Bear' }, { path: 'enhance-backgrounds' });
  expect(json).toEqual({ image: 'abcd', costUsd: 0.05 });
  expect(sent(0)).toMatchObject({ n: 1, response_format: 'b64_json' });
  expect(sent(0).images).toHaveLength(2);
});
