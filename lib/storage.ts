import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { convertLegacyScan } from './legacy';
import type { PhotoSet, ScanRecord } from './types';

/** Safari can't store Blobs in a private window, so photos are kept as plain bytes. */
interface StoredPhoto {
  bytes: ArrayBuffer;
  type: string;
}
/** A Blob only in records carried over from version 1. */
type Stored = StoredPhoto | Blob;

type StoredScan = Omit<ScanRecord, 'thumb'> & { thumb: Stored | null };
type StoredPhotoSet = Omit<PhotoSet, 'originals' | 'edited'> & { originals: Stored[]; edited: Stored[] };

interface FlipDb extends DBSchema {
  items: { key: string; value: StoredScan };
  photos: { key: string; value: StoredPhotoSet };
  /** Version 1 data. Read once during the upgrade and left in place as a backup. */
  scans: { key: number; value: unknown };
}

const DB_NAME = 'flipscanner';
const VERSION = 2;

/** Each photo's bytes, read once. Safari can fail to read a Blob it has read before. */
const packed = new WeakMap<Blob, Promise<StoredPhoto>>();

function pack(blob: Blob): Promise<StoredPhoto> {
  const known = packed.get(blob);
  if (known) return known;
  const reading = blob.arrayBuffer().then((bytes) => ({ bytes, type: blob.type }));
  packed.set(blob, reading);
  reading.catch(() => packed.delete(blob)); // Let the next save try again.
  return reading;
}

function unpack(photo: Stored): Blob {
  if (photo instanceof Blob) return photo;
  const blob = new Blob([photo.bytes], { type: photo.type });
  packed.set(blob, Promise.resolve(photo));
  return blob;
}

let dbPromise: Promise<IDBPDatabase<FlipDb>> | null = null;

function getDb() {
  dbPromise ??= openDB<FlipDb>(DB_NAME, VERSION, {
    async upgrade(db, oldVersion, _newVersion, tx) {
      if (oldVersion >= 2) return;
      db.createObjectStore('items', { keyPath: 'id' });
      db.createObjectStore('photos', { keyPath: 'id' });
      if (oldVersion !== 1) return;
      for (const old of await tx.objectStore('scans').getAll()) {
        const converted = convertLegacyScan(old);
        if (!converted) continue;
        await tx.objectStore('items').put(converted.record);
        await tx.objectStore('photos').put(converted.photos);
      }
    },
  }).catch((e: unknown) => {
    dbPromise = null; // Let the next call try again.
    throw e;
  });
  return dbPromise;
}

/** Runs writes one after another, so an older save can never land on top of a newer one. */
let lastWrite: Promise<unknown> = Promise.resolve();
function inOrder<T>(write: () => Promise<T>): Promise<T> {
  const result = lastWrite.then(write);
  lastWrite = result.catch(() => undefined);
  return result;
}

export const storage = {
  async loadAll(): Promise<ScanRecord[]> {
    const all = await (await getDb()).getAll('items');
    return all
      .map((s) => ({ ...s, thumb: s.thumb && unpack(s.thumb) }))
      .sort((a, b) => b.createdAt - a.createdAt);
  },
  save: (record: ScanRecord): Promise<void> =>
    inOrder(async () => {
      const thumb = record.thumb && (await pack(record.thumb));
      await (await getDb()).put('items', { ...record, thumb });
    }),
  async loadPhotos(id: string): Promise<PhotoSet | undefined> {
    const found = await (await getDb()).get('photos', id);
    return found && { id, originals: found.originals.map(unpack), edited: found.edited.map(unpack) };
  },
  savePhotos: ({ id, originals, edited }: PhotoSet): Promise<void> =>
    inOrder(async () => {
      const packed = {
        id,
        originals: await Promise.all(originals.map(pack)),
        edited: await Promise.all(edited.map(pack)),
      };
      await (await getDb()).put('photos', packed);
    }),
  remove: (id: string): Promise<void> =>
    inOrder(async () => {
      const tx = (await getDb()).transaction(['items', 'photos'], 'readwrite');
      await Promise.all([tx.objectStore('items').delete(id), tx.objectStore('photos').delete(id), tx.done]);
    }),
};

export type ScanStorage = typeof storage;
