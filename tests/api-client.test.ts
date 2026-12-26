import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { AnalyzeRequest, ScanNews } from '@/lib/types';
import { makeResult } from './fixtures';

const BODY: AnalyzeRequest = { images: [] };
const fetchMock = vi.fn<typeof fetch>();
/** Stands in for the page, which the user can leave and come back to. */
let page: EventTarget & { hidden: boolean };

function setHidden(hidden: boolean) {
  page.hidden = hidden;
  page.dispatchEvent(new Event('visibilitychange'));
}

const stream = (...events: unknown[]) => new Response(events.map((e) => `data: ${JSON.stringify(e)}\n\n`).join(''));
const done = { type: 'done', result: makeResult() };

async function scan(onNews: (n: ScanNews) => void = () => undefined) {
  const { requestScan } = await import('@/lib/api-client');
  return requestScan(BODY, onNews, new AbortController().signal);
}

beforeEach(() => {
  vi.resetModules();
  fetchMock.mockReset();
  page = Object.assign(new EventTarget(), { hidden: false });
  vi.stubGlobal('document', page);
  vi.stubGlobal('fetch', fetchMock);
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
});

it('passes news along and returns the result', async () => {
  fetchMock.mockResolvedValue(stream({ type: 'looking' }, done));
  const news: string[] = [];
  expect(await scan((n) => news.push(n.type))).toEqual(done.result);
  expect(news).toEqual(['looking']);
});

it("shows the server's own words for a failure", async () => {
  fetchMock.mockResolvedValue(stream({ type: 'looking' }, { type: 'error', code: 'timeout', error: 'Grok took too long.' }));
  await expect(scan()).rejects.toMatchObject({ code: 'timeout', message: 'Grok took too long.' });
});

describe('when the connection drops', () => {
  it('says so if the user was watching, and does not pay twice', async () => {
    fetchMock.mockResolvedValue(stream({ type: 'looking' }));
    await expect(scan()).rejects.toMatchObject({ code: 'offline' });
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('asks again once the user is back if the phone cut it off in the background', async () => {
    fetchMock
      .mockImplementationOnce(async () => {
        await new Promise((r) => setTimeout(r, 5));
        setHidden(true);
        throw new TypeError('Load failed');
      })
      .mockResolvedValueOnce(stream(done));
    const result = scan();
    await new Promise((r) => setTimeout(r, 25));
    expect(fetchMock).toHaveBeenCalledTimes(1); // Waits for the user to come back.
    setHidden(false);
    expect(await result).toEqual(done.result);
  });
});
