import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiFailure } from '@/lib/api-client';
import { ScanStore } from '@/lib/scan-store';
import type { ScanStorage } from '@/lib/storage';
import type { AnalyzeRequest, PhotoSet, PriceRequest, PriceResult, ScanNews, ScanRecord, ScanRequest, ScanResult } from '@/lib/types';
import { makeAnalysis, makePrices, makeResult, makeScan } from './fixtures';

const REQUEST: ScanRequest = { askingPrice: null, categoryHint: null, conditionHint: null, note: '' };
const photo = () => new Blob(['x'], { type: 'image/jpeg' });
const SMALL = new Blob(['small'], { type: 'image/jpeg' });
const tick = () => new Promise((r) => setTimeout(r, 5));

function memoryStorage(initial: ScanRecord[] = []) {
  const items = new Map(initial.map((s) => [s.id, s]));
  const photos = new Map<string, PhotoSet>(initial.map((s) => [s.id, { id: s.id, originals: [photo()], edited: [] }]));
  const storage: ScanStorage = {
    loadAll: async () => [...items.values()],
    save: async (r) => void items.set(r.id, r),
    loadPhotos: async (id) => photos.get(id),
    savePhotos: async (p) => void photos.set(p.id, p),
    remove: async (id) => {
      items.delete(id);
      photos.delete(id);
    },
  };
  return { storage, items };
}

interface Call<R> { resolve: (r: R) => void; reject: (e: Error) => void; signal: AbortSignal }
const NAMED = (({ identification, category, searchQuery }) => ({ identification, category, searchQuery }))(makeAnalysis());

function setup(initial: ScanRecord[] = [], storage = memoryStorage(initial), thumbnail: (photo: Blob) => Promise<Blob> = async () => SMALL) {
  const calls: (Call<ScanResult> & { body: AnalyzeRequest; news: (n: ScanNews) => void })[] = [];
  const priceCalls: (Call<PriceResult> & { body: PriceRequest })[] = [];
  const store = new ScanStore({
    storage: storage.storage,
    thumbnail,
    encode: async (p) => p.map(() => ({ data: 'x', mediaType: 'image/jpeg' })),
    scan: (body, news, signal) => new Promise((resolve, reject) => calls.push({ resolve, reject, signal, body, news })),
    findPrices: (body, _news, signal) => new Promise((resolve, reject) => priceCalls.push({ resolve, reject, signal, body })),
  });
  const find = (id: string) => store.getSnapshot().scans.find((s) => s.id === id);
  const statusOf = (id: string) => find(id)?.state.status;
  const priceOf = (id: string) => {
    const state = find(id)?.state;
    return state?.status === 'ready' ? state.draft.price : null;
  };
  return { store, calls, priceCalls, find, statusOf, priceOf, items: storage.items };
}

describe('ScanStore', () => {
  it('runs two at a time, oldest first, and starts the next when one ends', async () => {
    const { store, calls, statusOf } = setup();
    const ids = [];
    for (let i = 0; i < 4; i++) ids.push(await store.add([photo()], REQUEST));
    await tick();
    expect(calls).toHaveLength(2);
    expect(ids.map(statusOf)).toEqual(['scanning', 'scanning', 'queued', 'queued']);
    calls[0].resolve(makeResult());
    await tick();
    expect(ids.map(statusOf)).toEqual(['ready', 'scanning', 'scanning', 'queued']);
  });

  it('starts scanning before the small picture is ready, and survives one that fails', async () => {
    let finish: (small: Blob) => void = () => undefined;
    const slow = setup([], undefined, () => new Promise<Blob>((resolve) => (finish = resolve)));
    const source = photo();
    void slow.store.add([source], REQUEST);
    await tick();
    const thumb = () => slow.store.getSnapshot().scans[0].thumb;
    expect(slow.calls).toHaveLength(1);
    expect(thumb()).toBe(source);
    finish(SMALL);
    await tick();
    expect(thumb()).toBe(SMALL);

    const broken = setup([], undefined, () => Promise.reject(new Error('no canvas')));
    const id = await broken.store.add([source], REQUEST);
    expect(broken.find(id)?.thumb).toBe(source);
  });

  it('looks for prices as soon as the item has a name, without waiting for the listing', async () => {
    const { store, calls, priceCalls, find } = setup();
    const id = await store.add([photo()], { ...REQUEST, note: 'creased tag' });
    await tick();
    expect(priceCalls).toHaveLength(0);
    calls[0].news({ type: 'identified', item: NAMED });
    expect(find(id)?.state).toMatchObject({ status: 'scanning', name: 'Ty Princess the Bear' });
    expect(priceCalls[0].body).toMatchObject({ searchQuery: NAMED.searchQuery, note: 'creased tag' });
    calls[0].resolve(makeResult());
    await tick();
    expect(priceCalls).toHaveLength(1); // Not started a second time.
  });

  it.each([['before', true], ['after', false]])('uses prices that arrive %s the listing', async (_when, pricesFirst) => {
    const { store, calls, priceCalls, priceOf } = setup();
    const id = await store.add([photo()], REQUEST);
    await tick();
    calls[0].news({ type: 'identified', item: NAMED });
    const steps = [() => priceCalls[0].resolve(makePrices(20, 22, 24)), () => calls[0].resolve(makeResult())];
    for (const step of pricesFirst ? steps : steps.reverse()) {
      step();
      await tick();
    }
    expect(priceOf(id)).toBe(22);
  });

  it("leaves the user's own price alone when prices arrive", async () => {
    const { store, calls, priceCalls, priceOf } = setup();
    const id = await store.add([photo()], REQUEST);
    await tick();
    calls[0].resolve(makeResult());
    await tick();
    expect(priceOf(id)).toBe(7); // The middle of the 4 to 10 estimate.
    store.updateDraft(id, { price: 15 });
    priceCalls[0].resolve(makePrices(40));
    await tick();
    expect(priceOf(id)).toBe(15);
  });

  it('keeps the item when the price search fails, and can search again', async () => {
    const { store, calls, priceCalls, find, statusOf } = setup();
    const id = await store.add([photo()], REQUEST);
    await tick();
    calls[0].resolve(makeResult());
    await tick();
    priceCalls[0].reject(new Error('Too slow'));
    await tick();
    expect(statusOf(id)).toBe('ready');
    expect(find(id)?.prices).toEqual({ status: 'failed', message: 'Too slow' });
    store.recheckPrices(id);
    store.recheckPrices(id); // A double tap must not search twice.
    priceCalls[1].resolve(makePrices(9));
    await tick();
    expect(find(id)?.prices?.status).toBe('done');
    expect(priceCalls).toHaveLength(2);
  });

  it('takes a closer look only when asked, and still does after the app was locked', async () => {
    const { store, calls } = setup([makeScan()]);
    await store.load();
    store.retry('a', true);
    await tick();
    expect(calls[0].body.closer).toBe(true);
    calls[0].reject(new ApiFailure('locked', 'Enter the access code.'));
    await tick();
    store.unlock();
    await tick();
    expect(calls[1].body.closer).toBe(true);
    calls[1].resolve(makeResult());
    await tick();
    store.retry('a');
    await tick();
    expect(calls[2].body.closer).toBeUndefined();
  });

  it('stops the price search when the scan itself fails', async () => {
    const { store, calls, priceCalls, find } = setup();
    const id = await store.add([photo()], REQUEST);
    await tick();
    calls[0].news({ type: 'identified', item: NAMED });
    calls[0].reject(new Error('Cut off'));
    await tick();
    expect(priceCalls[0].signal.aborted).toBe(true);
    priceCalls[0].reject(new Error('aborted'));
    await tick();
    expect(find(id)).toMatchObject({ state: { status: 'failed' }, prices: undefined });
  });

  it('holds scans in line when the session ends, then runs them once unlocked', async () => {
    const { store, calls, statusOf } = setup();
    const ids = [await store.add([photo()], REQUEST), await store.add([photo()], REQUEST), await store.add([photo()], REQUEST)];
    await tick();
    for (const c of calls) c.reject(new ApiFailure('locked', 'Enter the access code to scan.'));
    await tick();
    expect(store.getSnapshot().locked).toBe(true);
    expect(ids.map(statusOf)).toEqual(['queued', 'queued', 'queued']);
    expect(calls).toHaveLength(2);
    store.unlock();
    await tick();
    expect(calls).toHaveLength(4);
    calls[2].resolve(makeResult());
    await tick();
    expect(statusOf(ids[0])).toBe('ready');
  });

  it('keeps going after a failure and can retry it', async () => {
    const { store, calls, statusOf } = setup();
    const id = await store.add([photo()], REQUEST);
    await tick();
    calls[0].reject(new Error('No signal'));
    await tick();
    expect(statusOf(id)).toBe('failed');
    store.retryFailed();
    await tick();
    calls[1].resolve(makeResult());
    await tick();
    expect(statusOf(id)).toBe('ready');
  });

  it('cancels a running scan and ignores its late answer', async () => {
    const { store, calls, priceCalls, items } = setup();
    const id = await store.add([photo()], REQUEST);
    await tick();
    calls[0].news({ type: 'identified', item: NAMED });
    await store.remove(id);
    expect([calls[0].signal.aborted, priceCalls[0].signal.aborted]).toEqual([true, true]);
    calls[0].resolve(makeResult());
    priceCalls[0].resolve(makePrices(5));
    await tick();
    expect(priceCalls).toHaveLength(1);
    expect(store.getSnapshot().scans).toEqual([]);
    expect(items.size).toBe(0);
  });

  it('gives back the old result when a rescan fails', async () => {
    const scan = makeScan({ prices: { status: 'done', result: makePrices(30) } });
    scan.state.draft.title = 'My edited title';
    const { store, calls } = setup([scan]);
    await store.load();
    store.retry('a');
    await tick();
    calls[0].reject(new Error('Busy'));
    await tick();
    const after = store.getSnapshot().scans[0];
    expect(after.rescanError).toBe('Busy');
    expect(after.state.status === 'ready' && after.state.draft.title).toBe('My edited title');
    expect(after.prices).toMatchObject({ status: 'done', result: { comps: [{ price: 30 }] } });
  });

  it('resumes queued scans on load but asks before repeating an interrupted one', async () => {
    const base = makeScan();
    const { store, calls, find, statusOf } = setup([
      { ...base, id: 'q', state: { status: 'queued' } },
      { ...base, id: 's', state: { status: 'scanning', startedAt: 1 } },
      { ...base, id: 'p', prices: { status: 'checking', startedAt: 1 } },
    ]);
    await store.load();
    await tick();
    expect(['q', 's', 'p'].map(statusOf)).toEqual(['scanning', 'failed', 'ready']);
    expect(find('p')?.prices?.status).toBe('failed');
    expect(calls).toHaveLength(1);
  });

  it('still scans when the browser refuses to store anything', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const refuse = async () => {
      throw new Error('QuotaExceededError');
    };
    const broken = { storage: { loadAll: refuse, save: refuse, loadPhotos: refuse, savePhotos: refuse, remove: refuse }, items: new Map() };
    const { store, calls, statusOf } = setup([], broken);
    await store.load();
    const id = await store.add([photo()], REQUEST);
    await tick();
    calls[0].resolve(makeResult());
    await tick();
    expect(statusOf(id)).toBe('ready');
    expect(store.getSnapshot().storageError).toBe(true);
  });
});

describe('storage upgrade', () => {
  beforeEach(() => vi.resetModules());

  it('brings version 1 scans across and leaves the originals in place', async () => {
    const v1 = await openDB('flipscanner', 1, {
      upgrade(db) {
        db.createObjectStore('scans', { keyPath: 'id' }).createIndex('timestamp', 'timestamp');
      },
    });
    await v1.put('scans', { id: 42, timestamp: '2026-04-14', identification: { name: 'Old bear' }, thumbnails: ['data:image/jpeg;base64,/9j/4AAQ'] });
    v1.close();

    const { storage } = await import('@/lib/storage');
    const all = await storage.loadAll();
    expect(all.map((s) => s.id)).toEqual(['v1-42']);
    expect((await storage.loadPhotos('v1-42'))?.originals).toHaveLength(1);
    const db = await openDB('flipscanner', 2);
    expect(await db.count('scans')).toBe(1);
    db.close();
  });

  it('gives photos back as they went in, and never lets an old save land last', async () => {
    const { storage } = await import('@/lib/storage');
    const record = makeScan({ id: 'b', thumb: new Blob(['thumb'], { type: 'image/jpeg' }) });
    await storage.savePhotos({ id: 'b', originals: [new Blob(['one'], { type: 'image/png' })], edited: [] });
    const slow = new Blob(['old']);
    slow.arrayBuffer = () => new Promise((r) => setTimeout(() => r(new ArrayBuffer(3)), 20));
    await Promise.all([
      storage.save({ ...record, thumb: slow, soldPrices: [1] }),
      storage.save({ ...record, soldPrices: [2] }),
    ]);
    const [loaded] = (await storage.loadAll()).filter((s) => s.id === 'b');
    expect(loaded.soldPrices).toEqual([2]);
    expect([await loaded.thumb?.text(), loaded.thumb?.type]).toEqual(['thumb', 'image/jpeg']);
    const photos = await storage.loadPhotos('b');
    expect([await photos?.originals[0].text(), photos?.originals[0].type]).toEqual(['one', 'image/png']);
  });
});
