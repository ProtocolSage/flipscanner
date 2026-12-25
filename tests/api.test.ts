import { beforeEach, describe, expect, it, vi } from 'vitest';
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

/** What the xAI Responses API returns, in the shape its official SDK parses. */
function xaiReply(analysis: unknown, opened: string[] = []) {
  return Response.json({
    object: 'response',
    status: 'completed',
    output: [
      { type: 'web_search_call', id: 'w', status: 'completed', action: { type: 'search', query: 'q', sources: opened.map((url) => ({ type: 'url', url })) } },
      { type: 'reasoning', id: 'r', status: 'completed', summary: [] },
      { type: 'message', id: 'm', role: 'assistant', status: 'completed', content: [{ type: 'output_text', text: typeof analysis === 'string' ? analysis : JSON.stringify(analysis), annotations: [] }] },
    ],
    usage: { input_tokens: 1, output_tokens: 1, cost_in_usd_ticks: 520_000_000 },
  });
}

async function call(body: unknown, init: { path?: 'analyze' | 'enhance-backgrounds'; type?: string } = {}) {
  const { POST } = init.path === 'enhance-backgrounds' ? await import('@/app/api/enhance-backgrounds/route') : await import('@/app/api/analyze/route');
  const res = await POST(
    new Request('http://t.test/api', {
      method: 'POST',
      headers: { 'content-type': init.type ?? 'application/json' },
      body: typeof body === 'string' ? body : JSON.stringify(body),
    })
  );
  return { status: res.status, json: await res.json() };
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
  await unlock(CODE);
});

describe('who can spend money', () => {
  it.each(['analyze', 'enhance-backgrounds'] as const)('%s turns away a locked caller before calling xAI', async (path) => {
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
    fetchMock.mockImplementation(async () => xaiReply(makeAnalysis()));
    const codes = [];
    for (let i = 0; i < 13; i++) codes.push((await call({ images: [IMAGE] })).status);
    expect(codes.slice(0, 12).every((c) => c === 200)).toBe(true);
    expect(codes[12]).toBe(429);
  });
  it('honors the daily limit', async () => {
    vi.stubEnv('SCANS_PER_DAY', '1');
    fetchMock.mockImplementation(async () => xaiReply(makeAnalysis()));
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
  it('turns search on, asks for the schema, and does not store photos at xAI', async () => {
    fetchMock.mockResolvedValue(xaiReply(makeAnalysis()));
    const { json } = await call({ images: [IMAGE, IMAGE], note: 'plays clean' });
    const body = sent(0);
    expect(body).toMatchObject({ model: 'grok-4.7', store: false, tools: [{ type: 'web_search' }] });
    expect(body.text.format).toMatchObject({ type: 'json_schema', strict: true });
    expect(body.text.format.schema.additionalProperties).toBe(false);
    expect(body.input[1].content.filter((c: { type: string }) => c.type === 'input_image')).toHaveLength(2);
    expect(json).toMatchObject({ searched: true, costUsd: 0.052 });
  });

  it('marks a comp as unsourced when its page was never opened', async () => {
    const comp = (url: string) => ({ title: 'x', price: 900, kind: 'sold' as const, source: 's', url, date: null });
    fetchMock.mockResolvedValue(
      xaiReply(makeAnalysis({ comps: [comp('https://worthpoint.com/item/real'), comp('https://worthpoint.com/item/made-up')] }), ['https://www.worthpoint.com/item/real'])
    );
    const { json } = await call({ images: [IMAGE] });
    expect(json.analysis.comps.map((c: { sourced: boolean }) => c.sourced)).toEqual([true, false]);
  });

  it.each([
    ['a server error', async () => new Response('boom', { status: 500 })],
    ['cut-off JSON', async () => xaiReply('{"identification":')],
    ['the wrong shape', async () => xaiReply({ hello: 'world' })],
    ['a dropped connection', async () => { throw new TypeError('fetch failed'); }],
  ])('falls back without search after %s, and says so', async (_name, first) => {
    const fake = { title: 'x', price: 900, kind: 'sold' as const, source: 's', url: 'https://a.test/b', date: null };
    fetchMock.mockImplementationOnce(first).mockResolvedValueOnce(xaiReply(makeAnalysis({ comps: [fake] })));
    const { status, json } = await call({ images: [IMAGE] });
    expect(status).toBe(200);
    expect(json.searched).toBe(false);
    expect(json.analysis.comps).toEqual([]);
    expect(sent(1).tools).toBeUndefined();
  });

  it('does not pay for a second try when the key is bad or the account is limited', async () => {
    fetchMock.mockResolvedValueOnce(new Response('secret detail', { status: 403 }));
    const denied = await call({ images: [IMAGE] });
    expect(denied.json.code).toBe('not_configured');
    expect(JSON.stringify(denied.json)).not.toContain('secret');
    fetchMock.mockResolvedValueOnce(new Response('', { status: 429 }));
    expect((await call({ images: [IMAGE] })).status).toBe(503);
    expect(fetchMock).toHaveBeenCalledTimes(2);
  });
});

it('edits one photo and returns the image itself, not a link that expires', async () => {
  fetchMock.mockResolvedValue(Response.json({ data: [{ b64_json: 'abcd' }], usage: { cost_in_usd_ticks: 5e8 } }));
  const { json } = await call({ image: IMAGE, itemName: 'Bear' }, { path: 'enhance-backgrounds' });
  expect(json).toEqual({ image: 'abcd', costUsd: 0.05 });
  expect(sent(0)).toMatchObject({ n: 1, response_format: 'b64_json' });
});
