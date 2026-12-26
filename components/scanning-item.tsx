'use client';

import { ArrowLeft, Check } from 'lucide-react';
import { scanStore } from '@/hooks/use-scans';
import { describePrices, describeWork } from '@/lib/progress';
import type { Progress } from '@/lib/scan-store';
import type { ScanRecord } from '@/lib/types';
import { BlobImage, Button, linkButton } from './ui';
import { Working } from './working';

type StepState = 'waiting' | 'now' | 'done';

function Step({ state, label, children }: { state: StepState; label: string; children?: React.ReactNode }) {
  return (
    <li className={`flex gap-4 py-4 ${state === 'waiting' ? 'text-soft' : ''}`}>
      <span
        aria-hidden
        className={`grid size-8 shrink-0 place-items-center rounded-full ${state === 'done' ? 'bg-lime text-black' : state === 'now' ? 'animate-pulse bg-sky' : 'bg-raised'}`}
      >
        {state === 'done' && <Check className="size-5" />}
      </span>
      <span className="min-w-0 flex-1">
        <span className="block font-display text-xl font-bold leading-8">{label}</span>
        {children}
      </span>
    </li>
  );
}

/** An item that isn't ready: what is happening to it, or what went wrong. */
export function ScanningItem({ scan, progress }: { scan: ScanRecord; progress: Progress | undefined }) {
  const { state, prices } = scan;
  const failed = state.status === 'failed';
  const name = state.status === 'scanning' ? state.name : undefined;
  const work = describeWork(scan, progress);
  const looking = state.status === 'scanning' && !name;

  return (
    <main className="mx-auto max-w-lg px-5 pb-12 pt-[max(0.75rem,env(safe-area-inset-top))]">
      <a href="#/items" aria-label="Back to items" className="-ml-3 grid size-12 place-items-center rounded-full">
        <ArrowLeft className="size-7" aria-hidden />
      </a>
      <div className="relative mt-2 aspect-[4/3] overflow-hidden rounded-[32px] bg-raised">
        {scan.thumb && <BlobImage blob={scan.thumb} alt="" className="size-full object-cover" />}
        {state.status === 'scanning' && (
          <span aria-hidden className="absolute inset-x-0 h-1.5 animate-sweep bg-sky shadow-[0_0_24px_6px_theme(colors.sky)]" />
        )}
      </div>

      {failed ? (
        <>
          <h1 className="mt-6 font-display text-3xl font-bold leading-tight">That scan failed</h1>
          <p role="alert" className="mt-2 text-soft">{state.message}</p>
          <div className="mt-6 grid gap-2">
            <Button variant="solid" className="min-h-14 text-lg" onClick={() => scanStore.retry(scan.id)}>Try again</Button>
            <Button
              onClick={() => {
                window.location.hash = '#/items';
                void scanStore.remove(scan.id);
              }}
            >
              Remove
            </Button>
          </div>
        </>
      ) : (
        <>
          <h1 aria-live="polite" className="mt-6 font-display text-3xl font-bold leading-tight">{name ?? 'Scanning'}</h1>
          <ol className="mt-3 divide-y divide-line">
            <Step state={name ? 'done' : looking ? 'now' : 'waiting'} label="Work out what it is">
              {!name && work && <Working work={work} className="text-soft" />}
            </Step>
            <Step state={name ? 'now' : 'waiting'} label="Write the listing">
              {name && work && <Working work={work} className="text-soft" />}
            </Step>
            <Step
              state={prices?.status === 'checking' ? 'now' : prices?.status === 'done' ? 'done' : 'waiting'}
              label="Find real prices"
            >
              {prices?.status === 'checking' && (
                <Working work={{ text: describePrices(progress), since: prices.startedAt }} className="text-soft" />
              )}
            </Step>
          </ol>
          <div className="mt-6 grid gap-2">
            <a href="#/" className={`${linkButton('lemon')} min-h-14 text-lg`}>Scan another meanwhile</a>
            <Button
              onClick={() => {
                window.location.hash = '#/';
                void scanStore.remove(scan.id);
              }}
            >
              Cancel
            </Button>
          </div>
        </>
      )}
    </main>
  );
}
