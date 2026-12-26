'use client';

import { useEffect, useState } from 'react';
import { useRoute } from '@/hooks/use-route';
import { scanStore, useScans, useWakeLock } from '@/hooks/use-scans';
import { isWorking } from '@/lib/types';
import { CameraView, EMPTY_SHOT } from './camera-view';
import { ItemView } from './item-view';
import { ItemsView } from './items-view';
import { LockScreen } from './lock-screen';
import { linkButton } from './ui';

export function FlipScanner({ unlocked: initiallyUnlocked }: { unlocked: boolean }) {
  const route = useRoute();
  const { scans, progress, loaded, storageError, locked } = useScans();
  const [unlocked, setUnlocked] = useState(initiallyUnlocked);
  /** Held here so photos already taken survive a visit to another screen. */
  const [shot, setShot] = useState(EMPTY_SHOT);
  useWakeLock(scans.some(isWorking));

  const place = route.view === 'item' ? `item/${route.id}` : route.view;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [place]);

  if (!unlocked || locked) {
    return (
      <LockScreen
        onUnlock={() => {
          setUnlocked(true);
          scanStore.unlock();
        }}
      />
    );
  }

  const open = route.view === 'item' ? scans.find((s) => s.id === route.id) : undefined;
  return (
    <>
      {storageError && (
        <p role="alert" className="bg-punch px-5 py-3 font-semibold text-black">
          This browser isn&apos;t saving your items. They will be gone when you close the page. Leave private browsing or
          free up space, then reload.
        </p>
      )}
      {route.view === 'scan' && <CameraView scans={scans} progress={progress} loaded={loaded} shot={shot} setShot={setShot} />}
      {route.view === 'items' && <ItemsView scans={scans} progress={progress} loaded={loaded} />}
      {route.view === 'item' &&
        (open ? (
          <ItemView key={open.id} scan={open} progress={progress[open.id]} />
        ) : (
          loaded && (
            <main className="grid min-h-dvh place-content-center gap-5 px-8 text-center">
              <h1 className="font-display text-3xl font-bold">That item isn&apos;t on this phone</h1>
              <a href="#/items" className={linkButton('solid')}>See your items</a>
            </main>
          )
        ))}
    </>
  );
}
