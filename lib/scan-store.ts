import { ApiFailure } from './api-client';
import { valueItem } from './pricing';
import type { ScanStorage } from './storage';
import type {
  AnalyzeRequest,
  AnalyzeResponse,
  ListingDraft,
  ScanRecord,
  ScanRequest,
  ScanState,
} from './types';

/** Two at once keeps a pile moving without tripping the per-minute limit. */
const MAX_PARALLEL = 2;

interface Deps {
  storage: ScanStorage;
  analyze: (body: AnalyzeRequest, signal: AbortSignal) => Promise<AnalyzeResponse>;
  encode: (photos: Blob[]) => Promise<AnalyzeRequest['images']>;
}

export interface Snapshot {
  scans: ScanRecord[];
  loaded: boolean;
  /** Set when the browser refuses to store data, for example in private mode. */
  storageError: boolean;
  /** The server wants the access code. Scans wait until unlock() is called. */
  locked: boolean;
}

function firstDraft(result: AnalyzeResponse): ListingDraft {
  const { analysis } = result;
  return {
    title: analysis.listing.title,
    description: analysis.listing.description,
    condition: analysis.condition.ebayGrade,
    price: valueItem(analysis.comps, [], analysis.estimate).prices.fair,
  };
}

/** Owns every scan and runs the queue, so scanning continues while the user moves on. */
export class ScanStore {
  private snapshot: Snapshot = { scans: [], loaded: false, storageError: false, locked: false };
  private listeners = new Set<() => void>();
  private running = new Map<string, AbortController>();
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

  async add(photos: Blob[], thumb: Blob | null, request: ScanRequest): Promise<string> {
    const record: ScanRecord = {
      id: crypto.randomUUID(),
      createdAt: Date.now(),
      thumb,
      request,
      soldPrices: [],
      listed: false,
      state: { status: 'queued' },
    };
    this.pendingPhotos.set(record.id, photos);
    this.set({ scans: [record, ...this.snapshot.scans] });
    await this.write(async () => {
      await this.deps.storage.savePhotos({ id: record.id, originals: photos, edited: [] });
      await this.deps.storage.save(record);
    });
    this.pump();
    return record.id;
  }

  update(id: string, patch: Partial<Pick<ScanRecord, 'request' | 'soldPrices' | 'listed'>>) {
    this.patch(id, (s) => ({ ...s, ...patch }));
  }

  updateDraft(id: string, patch: Partial<ListingDraft>) {
    this.patch(id, (s) =>
      s.state.status === 'ready'
        ? { ...s, state: { ...s.state, draft: { ...s.state.draft, ...patch } } }
        : s
    );
  }

  /** Tries a failed scan again, or rescans a finished one. */
  retry(id: string) {
    if (this.running.has(id)) return;
    this.patch(id, (s) => ({
      ...s,
      state: { status: 'queued' },
      previous: s.state.status === 'ready' ? s.state : s.previous,
      rescanError: undefined,
    }));
    this.pump();
  }

  retryFailed() {
    for (const s of this.snapshot.scans) if (s.state.status === 'failed') this.retry(s.id);
  }

  async remove(id: string): Promise<void> {
    this.running.get(id)?.abort();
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
          if (s.state.status !== 'scanning') return s;
          // The page closed mid-scan. It may already have been billed, so ask first.
          const message = 'The app closed before this finished.';
          return s.previous
            ? { ...s, state: s.previous, previous: undefined, rescanError: message }
            : { ...s, state: { status: 'failed', message } };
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
      if (this.running.size >= MAX_PARALLEL) return;
      if (!this.running.has(scan.id)) void this.run(scan);
    }
  }

  private async run(scan: ScanRecord) {
    const abort = new AbortController();
    this.running.set(scan.id, abort);
    this.setState(scan.id, { status: 'scanning', startedAt: Date.now() });
    try {
      const photos =
        this.pendingPhotos.get(scan.id) ??
        (await this.deps.storage.loadPhotos(scan.id))?.originals ??
        [];
      if (photos.length === 0) throw new Error('The photos for this item are missing.');
      const { categoryHint, conditionHint, note } = scan.request;
      const result = await this.deps.analyze(
        {
          images: await this.deps.encode(photos),
          ...(categoryHint && { categoryHint }),
          ...(conditionHint && { conditionHint }),
          ...(note && { note }),
        },
        abort.signal
      );
      this.patch(scan.id, (s) => ({
        ...s,
        legacy: undefined,
        previous: undefined,
        state: { status: 'ready', result, draft: firstDraft(result) },
      }));
      if (!this.snapshot.storageError) this.pendingPhotos.delete(scan.id);
    } catch (e) {
      if (abort.signal.aborted) return;
      if (e instanceof ApiFailure && e.code === 'locked') {
        // Nothing was billed. Keep the scan in line until the code is entered.
        this.lock();
        this.setState(scan.id, { status: 'queued' });
        return;
      }
      this.fail(scan.id, e instanceof Error ? e.message : 'The scan failed. Try again.');
    } finally {
      this.running.delete(scan.id);
      this.pump();
    }
  }

  private fail(id: string, message: string) {
    this.patch(id, (s) =>
      s.previous
        ? { ...s, state: s.previous, previous: undefined, rescanError: message }
        : { ...s, state: { status: 'failed', message } }
    );
  }

  private setState(id: string, state: ScanState) {
    this.patch(id, (s) => ({ ...s, state }));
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
