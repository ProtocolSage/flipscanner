'use client';

import { useEffect, useSyncExternalStore } from 'react';
import { requestAnalysis } from '@/lib/api-client';
import { encodeForUpload } from '@/lib/images';
import { ScanStore, type Snapshot } from '@/lib/scan-store';
import { storage } from '@/lib/storage';

export const scanStore = new ScanStore({ storage, analyze: requestAnalysis, encode: encodeForUpload });

const SERVER_SNAPSHOT: Snapshot = { scans: [], loaded: false, storageError: false, locked: false };

export function useScans(): Snapshot {
  const snapshot = useSyncExternalStore(
    scanStore.subscribe,
    scanStore.getSnapshot,
    () => SERVER_SNAPSHOT
  );
  useEffect(() => {
    void scanStore.load();
  }, []);
  return snapshot;
}

/** Phones drop connections when the screen locks, so hold it on while scans run. */
export function useWakeLock(active: boolean) {
  useEffect(() => {
    if (!active || !('wakeLock' in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let done = false;
    const acquire = async () => {
      if (document.visibilityState !== 'visible') return;
      try {
        const next = await navigator.wakeLock.request('screen');
        if (done) void next.release();
        else lock = next;
      } catch {
        // Low battery or an unsupported browser. Scans still run without it.
      }
    };
    void acquire();
    document.addEventListener('visibilitychange', acquire);
    return () => {
      done = true;
      document.removeEventListener('visibilitychange', acquire);
      void lock?.release();
    };
  }, [active]);
}
