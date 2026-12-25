'use client';

import { UserButton, useAuth, useClerk } from '@clerk/nextjs';
import { Camera, Package } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useRoute } from '@/hooks/use-route';
import { useScans, useWakeLock } from '@/hooks/use-scans';
import { isReady } from '@/lib/types';
import { ItemView } from './item-view';
import { ItemsView } from './items-view';
import { EMPTY_FORM, ScanView } from './scan-view';
import { Button } from './ui';

export function FlipScanner() {
  const route = useRoute();
  const { scans, loaded, storageError } = useScans();
  const { isLoaded, isSignedIn } = useAuth();
  const clerk = useClerk();
  /** Held here so photos already taken survive a visit to another screen. */
  const [form, setForm] = useState(EMPTY_FORM);
  const signedOut = isLoaded && !isSignedIn;
  const working = scans.some((s) => s.state.status === 'scanning' || s.state.status === 'queued');
  useWakeLock(working);

  const place = route.view === 'item' ? `item/${route.id}` : route.view;
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [place]);

  const signIn = () => clerk.openSignIn({});
  const open = route.view === 'item' ? scans.find((s) => s.id === route.id) : undefined;

  return (
    <div className="mx-auto flex min-h-dvh max-w-2xl flex-col px-4 pb-28 pt-[max(1rem,env(safe-area-inset-top))]">
      <header className="flex min-h-11 items-center justify-between">
        <a href="#/" className="rounded font-tag text-3xl font-extrabold leading-none text-foil">
          FlipScanner
        </a>
        {signedOut ? <Button variant="quiet" onClick={signIn}>Sign in</Button> : isSignedIn && <UserButton />}
      </header>

      {storageError && (
        <p role="alert" className="mt-3 rounded-lg border border-coral/60 p-3 text-coral">
          This browser isn&apos;t saving your items. They will be gone when you close the page. Leave private
          browsing or free up space, then reload.
        </p>
      )}

      <main className="mt-4 flex-1">
        {route.view === 'scan' && (
          <ScanView scans={scans} form={form} setForm={setForm} onNeedSignIn={signedOut ? signIn : null} />
        )}
        {route.view === 'items' && <ItemsView scans={scans} loaded={loaded} />}
        {route.view === 'item' &&
          (open ? (
            <ItemView key={open.id} scan={open} onNeedSignIn={signedOut ? signIn : null} />
          ) : (
            loaded && (
              <p className="py-16 text-center text-mist">
                That item isn&apos;t on this device. <a href="#/items" className="text-foil underline">See your items</a>
              </p>
            )
          ))}
      </main>

      <nav
        aria-label="Main"
        className="fixed inset-x-0 bottom-0 z-10 border-t border-seam bg-velvet pb-[env(safe-area-inset-bottom)]"
      >
        <div className="mx-auto grid max-w-2xl grid-cols-2">
          <NavLink href="#/" current={route.view === 'scan'} icon={<Camera className="size-6" aria-hidden />}>
            Scan
          </NavLink>
          <NavLink href="#/items" current={route.view !== 'scan'} icon={<Package className="size-6" aria-hidden />}>
            Items{scans.length > 0 && ` (${scans.length})`}
          </NavLink>
        </div>
      </nav>
      <p className="sr-only" aria-live="polite">
        {working ? 'Scanning' : loaded ? `${scans.filter(isReady).length} items ready` : ''}
      </p>
    </div>
  );
}

function NavLink({ href, current, icon, children }: {
  href: string;
  current: boolean;
  icon: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <a
      href={href}
      aria-current={current ? 'page' : undefined}
      className={`flex min-h-16 flex-col items-center justify-center gap-0.5 text-sm font-semibold ${
        current ? 'text-foil' : 'text-mist'
      }`}
    >
      {icon}
      <span>{children}</span>
    </a>
  );
}
