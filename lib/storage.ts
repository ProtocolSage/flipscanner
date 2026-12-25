import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import { convertLegacyScan } from './legacy';
import type { PhotoSet, ScanRecord } from './types';

interface FlipDb extends DBSchema {
  items: { key: string; value: ScanRecord };
  photos: { key: string; value: PhotoSet };
  /** Version 1 data. Read once during the upgrade and left in place as a backup. */
  scans: { key: number; value: unknown };
}

const DB_NAME = 'flipscanner';
const VERSION = 2;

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

export const storage = {
  async loadAll(): Promise<ScanRecord[]> {
    const all = await (await getDb()).getAll('items');
    return all.sort((a, b) => b.createdAt - a.createdAt);
  },
  async save(record: ScanRecord): Promise<void> {
    await (await getDb()).put('items', record);
  },
  async loadPhotos(id: string): Promise<PhotoSet | undefined> {
    return (await getDb()).get('photos', id);
  },
  async savePhotos(photos: PhotoSet): Promise<void> {
    await (await getDb()).put('photos', photos);
  },
  async remove(id: string): Promise<void> {
    const tx = (await getDb()).transaction(['items', 'photos'], 'readwrite');
    await Promise.all([
      tx.objectStore('items').delete(id),
      tx.objectStore('photos').delete(id),
      tx.done,
    ]);
  },
};

export type ScanStorage = typeof storage;
