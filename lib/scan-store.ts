import type { Identified } from './analysis';
import { ApiFailure } from './api-client';
import { valuationOf } from './ebay';
import type { ScanStorage } from './storage';
import {
  isReady,
  type AnalyzeRequest,
  type ListingDraft,
  type PriceCheck,
  type PriceNews,
  type PriceRequest,
  type PriceResult,
  type ScanNews,
  type ScanRecord,
  type ScanRequest,
  type ScanResult,
} from './types';

/** Two at once keeps a pile moving without tripping the per-minute limit. */
const MAX_PARALLEL = 2;

interface Deps {
  storage: ScanStorage;
  thumbnail: (photo: Blob) => Promise<Blob>;
  encode: (photos: Blob[]) => Promise<AnalyzeRequest['images']>;
  scan: (body: AnalyzeRequest, onNews: (news: ScanNews) => void, signal: AbortSignal) => Promise<ScanResult>;
  findPrices: (
    body: PriceRequest,
    onNews: (news: PriceNews) => void,
    signal: AbortSignal
  ) => Promise<PriceResult>;
}

/** The latest news about work in progress. Kept out of storage: it means nothing later. */
export interface Progress {
  scan?: ScanNews;
  prices?: PriceNews;
}

export interface Snapshot {
  scans: ScanRecord[];
  progress: Readonly<Record<string, Progress | undefined>>;
  loaded: boolean;
  /** Set when the browser refuses to store data, for example in private mode. */
  storageError: boolean;
  /** The server wants the access code. Scans wait until unlock() is called. */
  locked: boolean;
}

export const EMPTY_SNAPSHOT: Snapshot = {
  scans: [],
  progress: {},
  loaded: false,
  storageError: false,
  locked: false,
};

const INTERRUPTED = 'The app closed before this finished.';
const messageOf = (e: unknown) => (e instanceof Error ? e.message : 'Something went wrong. Try again.');

function finish(scan: ScanRecord, result: ScanResult): ScanRecord {
  const { analysis } = result;
  const draft: ListingDraft = {
    title: analysis.listing.title,
    description: analysis.listing.description,
    condition: analysis.condition.ebayGrade,
    price: 0,
  };
  const ready = { ...scan, state: { status: 'ready' as const, result, draft } };
  draft.price = valuationOf(ready).prices.fair;
  return { ...ready, legacy: undefined, previous: undefined };
}

/** Moves the list price with new evidence, unless the user has set their own. */
function followEvidence(before: ScanRecord, after: ScanRecord): ScanRecord {
  if (!isReady(before) || !isReady(after)) return after;
  const { draft } = before.state;
  if (draft.price !== valuationOf(before).prices.fair) return after;
  return { ...after, state: { ...after.state, draft: { ...draft, price: valuationOf(after).prices.fair } } };
}

/** Puts back the result a rescan was meant to replace. */
const restore = (scan: ScanRecord, rescanError: string): ScanRecord =>
  scan.previous ? { ...scan, ...scan.previous, previous: undefined, rescanError } : scan;

/**
 * Owns every scan and runs the queue, so scanning continues while the user moves
 * on. Each item takes two requests. The first names it and writes the listing.
 * The second looks for prices, and starts as soon as the item has a name.
 */
export class ScanStore {
  private snapshot: Snapshot = EMPTY_SNAPSHOT;
  private listeners = new Set<() => void>();
  private scanning = new Map<string, AbortController>();
  private pricing = new Map<string, AbortController>();
  /** Photos of new scans, so a scan still runs if the browser won't store them. */
  private pendingPhotos = new Map<string, Blob[]>();
  private loading: Promise<void> | null = null;

  constructor(private readonly deps: Deps) {}

  lock = () => this.set({ locked: true });

  unlock = () => {
    this.set({ locked: false });
    this.pump();
  };

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getSnapshot = () => this.snapshot;

  load(): Promise<void> {
    this.loading ??= this.readStorage();
    return this.loading;
  }

  async add(photos: Blob[], request: ScanRequest): Promise<string> {
    const record: ScanRecord = {
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      thumb: photos[0] ?? null, // Stands in until its small copy is made.
      request,
      soldPrices: [],
      listed: false,
      state: { status: 'queued' },
    };
    this.pendingPhotos.set(record.id, photos);
    this.set({ scans: [record, ...this.snapshot.scans] });
    // Start right away. Shrinking and saving photos shouldn't hold up the scan.
    this.pump();
    const thumb = await this.deps.thumbnail(photos[0]).catch(() => null);
    if (thumb) this.patch(record.id, (s) => ({ ...s, thumb }));
    await this.write(async () => {
      await this.deps.storage.savePhotos({ id: record.id, originals: photos, edited: [] });
      const latest = this.find(record.id);
      if (latest) await this.deps.storage.save(latest);
      else await this.deps.storage.remove(record.id); // Cancelled in the meantime.
    });
    return record.id;
  }

  update(id: string, patch: Partial<Pick<ScanRecord, 'request' | 'listed'>>) {
    this.patch(id, (s) => ({ ...s, ...patch }));
  }

  updateDraft(id: string, patch: Partial<ListingDraft>) {
    this.patch(id, (s) =>
      isReady(s) ? { ...s, state: { ...s.state, draft: { ...s.state.draft, ...patch } } } : s
    );
  }

  setSoldPrices(id: string, soldPrices: number[]) {
    this.patch(id, (s) => followEvidence(s, { ...s, soldPrices }));
  }

  /** Tries a failed scan again, or rescans a finished one, with the careful model if asked. */
  retry(id: string, closer = false) {
    if (this.scanning.has(id)) return;
    this.pricing.get(id)?.abort();
    this.patch(id, (s) => ({
      ...s,
      state: { status: 'queued', closer },
      prices: undefined,
      previous: isReady(s) ? { state: s.state, prices: s.prices } : s.previous,
      rescanError: undefined,
    }));
    this.pump();
  }

  retryFailed() {
    for (const s of this.snapshot.scans) if (s.state.status === 'failed') this.retry(s.id);
  }

  /** Looks for prices again without rescanning the photos. */
  recheckPrices(id: string) {
    const scan = this.find(id);
    if (scan && isReady(scan) && !this.pricing.has(id)) void this.checkPrices(id, scan.state.result.analysis);
  }

  async remove(id: string): Promise<void> {
    this.scanning.get(id)?.abort();
    this.pricing.get(id)?.abort();
    this.pendingPhotos.delete(id);
    this.set({ scans: this.snapshot.scans.filter((s) => s.id !== id) });
    await this.write(() => this.deps.storage.remove(id));
  }

  private async readStorage() {
    try {
      const stored = await this.deps.storage.loadAll();
      const known = new Set(this.snapshot.scans.map((s) => s.id));
      const restored = stored
        .filter((s) => !known.has(s.id))
        .map((s): ScanRecord => {
          const prices: PriceCheck | undefined =
            s.prices?.status === 'checking' ? { status: 'failed', message: INTERRUPTED } : s.prices;
          if (s.state.status !== 'scanning') return { ...s, prices };
          // The page closed mid-scan. It may already have been billed, so ask first.
          return s.previous
            ? restore(s, INTERRUPTED)
            : { ...s, prices: undefined, state: { status: 'failed', message: INTERRUPTED } };
        });
      this.set({ scans: [...this.snapshot.scans, ...restored], loaded: true });
    } catch (e) {
      console.error('Loading saved scans failed', e);
      this.set({ loaded: true, storageError: true });
    }
    this.pump();
  }

  private pump() {
    if (this.snapshot.locked) return;
    // Oldest first, so results arrive in the order the items were photographed.
    const queued = this.snapshot.scans.filter((s) => s.state.status === 'queued').reverse();
    for (const scan of queued) {
      if (this.scanning.size >= MAX_PARALLEL) return;
      if (!this.scanning.has(scan.id)) void this.run(scan);
    }
  }

  private async run(scan: ScanRecord) {
    const { id } = scan;
    const closer = scan.state.status === 'queued' && scan.state.closer === true;
    const abort = new AbortController();
    this.scanning.set(id, abort);
    this.patch(id, (s) => ({ ...s, state: { status: 'scanning', startedAt: Date.now() } }));
    try {
      const photos =
        this.pendingPhotos.get(id) ?? (await this.deps.storage.loadPhotos(id))?.originals ?? [];
      if (photos.length === 0) throw new Error('The photos for this item are missing.');
      const { categoryHint, conditionHint, note } = scan.request;
      const result = await this.deps.scan(
        {
          images: await this.deps.encode(photos),
          ...(categoryHint && { categoryHint }),
          ...(conditionHint && { conditionHint }),
          ...(note && { note }),
          ...(closer && { closer }),
        },
        (news) => {
          this.report(id, { scan: news });
          if (news.type !== 'identified') return;
          this.patch(id, (s) =>
            s.state.status === 'scanning'
              ? { ...s, state: { ...s.state, name: news.item.identification.name } }
              : s
          );
          void this.checkPrices(id, news.item);
        },
        abort.signal
      );
      this.patch(id, (s) => finish(s, result));
      if (!this.snapshot.storageError) this.pendingPhotos.delete(id);
      // The name normally arrives early. If it didn't, start the search now.
      const latest = this.find(id);
      if (latest && !latest.prices) void this.checkPrices(id, result.analysis);
    } catch (e) {
      if (abort.signal.aborted) return;
      this.pricing.get(id)?.abort();
      if (e instanceof ApiFailure && e.code === 'locked') {
        // Nothing was billed. Keep the scan in line until the code is entered.
        this.lock();
        this.patch(id, (s) => ({ ...s, prices: undefined, state: { status: 'queued', closer } }));
        return;
      }
      const message = messageOf(e);
      this.patch(id, (s) =>
        s.previous
          ? restore(s, message)
          : { ...s, prices: undefined, state: { status: 'failed', message } }
      );
    } finally {
      this.scanning.delete(id);
      this.report(id, { scan: undefined });
      this.pump();
    }
  }

  private async checkPrices(id: string, item: Identified) {
    const abort = new AbortController();
    this.pricing.set(id, abort);
    this.patch(id, (s) => ({ ...s, prices: { status: 'checking', startedAt: Date.now() } }));
    const settle = (prices: PriceCheck) => {
      if (!abort.signal.aborted) this.patch(id, (s) => followEvidence(s, { ...s, prices }));
    };
    try {
      const request = this.find(id)?.request;
      const { identification, category, searchQuery } = item;
      const result = await this.deps.findPrices(
        {
          identification,
          category,
          searchQuery,
          ...(request?.conditionHint && { conditionHint: request.conditionHint }),
          ...(request?.note && { note: request.note }),
        },
        (news) => this.report(id, { prices: news }),
        abort.signal
      );
      settle({ status: 'done', result });
    } catch (e) {
      if (e instanceof ApiFailure && e.code === 'locked') this.lock();
      settle({ status: 'failed', message: messageOf(e) });
    } finally {
      if (this.pricing.get(id) === abort) {
        this.pricing.delete(id);
        this.report(id, { prices: undefined });
      }
    }
  }

  private find(id: string) {
    return this.snapshot.scans.find((s) => s.id === id);
  }

  private report(id: string, news: Progress) {
    if (!this.find(id)) return;
    const { progress } = this.snapshot;
    this.set({ progress: { ...progress, [id]: { ...progress[id], ...news } } });
  }

  private patch(id: string, change: (s: ScanRecord) => ScanRecord) {
    let changed: ScanRecord | null = null;
    const scans = this.snapshot.scans.map((s) => {
      if (s.id !== id) return s;
      changed = change(s);
      return changed;
    });
    if (!changed) return;
    this.set({ scans });
    const record: ScanRecord = changed;
    void this.write(() => this.deps.storage.save(record));
  }

  private async write(action: () => Promise<void>) {
    try {
      await action();
    } catch (e) {
      console.error('Saving failed', e);
      this.set({ storageError: true });
    }
  }

  private set(patch: Partial<Snapshot>) {
    this.snapshot = { ...this.snapshot, ...patch };
    for (const l of this.listeners) l();
  }
}
