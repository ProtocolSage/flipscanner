import 'fake-indexeddb/auto';
import { openDB } from 'idb';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ApiFailure } from '@/lib/api-client';
import { ScanStore } from '@/lib/scan-store';
import type { ScanStorage } from '@/lib/storage';
import type { AnalyzeResponse, PhotoSet, ScanRecord, ScanRequest } from '@/lib/types';
import { makeResponse, makeScan } from './fixtures';

const REQUEST: ScanRequest = { askingPrice: null, categoryHint: null, conditionHint: null, note: '' };
const photo = () => new Blob(['x'], { type: 'image/jpeg' });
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

function setup(initial: ScanRecord[] = [], storage = memoryStorage(initial)) {
  const calls: { resolve: (r: AnalyzeResponse) => void; reject: (e: Error) => void; signal: AbortSignal }[] = [];
  const store = new ScanStore({
    storage: storage.storage,
    encode: async (p) => p.map(() => ({ data: 'x', mediaType: 'image/jpeg' })),
    analyze: (_body, signal) => new Promise((resolve, reject) => calls.push({ resolve, reject, signal })),
  });
  const statusOf = (id: string) => store.getSnapshot().scans.find((s) => s.id === id)?.state.status;
  return { store, calls, statusOf, items: storage.items };
}

describe('ScanStore', () => {
  it('runs two at a time, oldest first, and starts the next when one ends', async () => {
    const { store, calls, statusOf } = setup();
    const ids = [];
    for (let i = 0; i < 4; i++) ids.push(await store.add([photo()], null, REQUEST));
    await tick();
    expect(calls).toHaveLength(2);
    expect(ids.map(statusOf)).toEqual(['scanning', 'scanning', 'queued', 'queued']);
    calls[0].resolve(makeResponse());
    await tick();
    expect(ids.map(statusOf)).toEqual(['ready', 'scanning', 'scanning', 'queued']);
  });

  it('holds scans in line when the session ends, then runs them once unlocked', async () => {
    const { store, calls, statusOf } = setup();
    const ids = [await store.add([photo()], null, REQUEST), await store.add([photo()], null, REQUEST), await store.add([photo()], null, REQUEST)];
    await tick();
    for (const c of calls) c.reject(new ApiFailure('locked', 'Enter the access code to scan.'));
    await tick();
    expect(store.getSnapshot().locked).toBe(true);
    expect(ids.map(statusOf)).toEqual(['queued', 'queued', 'queued']);
    expect(calls).toHaveLength(2);
    store.unlock();
    await tick();
    expect(calls).toHaveLength(4);
    calls[2].resolve(makeResponse());
    await tick();
    expect(statusOf(ids[0])).toBe('ready');
  });

  it('keeps going after a failure and can retry it', async () => {
    const { store, calls, statusOf } = setup();
    const id = await store.add([photo()], null, REQUEST);
    await tick();
    calls[0].reject(new Error('No signal'));
    await tick();
    expect(statusOf(id)).toBe('failed');
    store.retryFailed();
    await tick();
    calls[1].resolve(makeResponse());
    await tick();
    expect(statusOf(id)).toBe('ready');
  });

  it('cancels a running scan and ignores its late answer', async () => {
    const { store, calls, items } = setup();
    const id = await store.add([photo()], null, REQUEST);
    await tick();
    await store.remove(id);
    expect(calls[0].signal.aborted).toBe(true);
    calls[0].resolve(makeResponse());
    await tick();
    expect(store.getSnapshot().scans).toEqual([]);
    expect(items.size).toBe(0);
  });

  it('gives back the old result when a rescan fails', async () => {
    const scan = makeScan();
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
  });

  it('resumes queued scans on load but asks before repeating an interrupted one', async () => {
    const base = makeScan();
    const { store, calls, statusOf } = setup([
      { ...base, id: 'q', state: { status: 'queued' } },
      { ...base, id: 's', state: { status: 'scanning', startedAt: 1 } },
    ]);
    await store.load();
    await tick();
    expect([statusOf('q'), statusOf('s')]).toEqual(['scanning', 'failed']);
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
    const id = await store.add([photo()], null, REQUEST);
    await tick();
    calls[0].resolve(makeResponse());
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
});
