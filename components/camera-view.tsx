'use client';

import { Images, SlidersHorizontal, X, Zap, ZapOff } from 'lucide-react';
import { useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { useCamera } from '@/hooks/use-camera';
import { scanStore } from '@/hooks/use-scans';
import { makeThumb, preparePhoto } from '@/lib/images';
import { parsePrice } from '@/lib/pricing';
import type { Snapshot } from '@/lib/scan-store';
import { isWorking } from '@/lib/types';
import { DetailsSheet, EMPTY_DETAILS, type Details } from './details-sheet';
import { ScanBanner } from './scan-banner';
import { BlobImage, Button, IconButton } from './ui';

const MAX_PHOTOS = 4;

export interface Shot {
  photos: { id: string; blob: Blob }[];
  buying: boolean;
  asking: string;
  details: Details;
}
export const EMPTY_SHOT: Shot = { photos: [], buying: false, asking: '', details: EMPTY_DETAILS };

const TROUBLE = {
  denied: {
    title: 'Camera access is off',
    help: 'Allow the camera for this site in your browser settings, then try again. You can still use photos you have.',
  },
  missing: { title: 'No camera here', help: 'Use photos you already have.' },
  stuck: {
    title: "The camera isn't responding",
    help: 'Another app may be using it. Close that app, then try again.',
  },
} as const;

const HINTS = ['Front of the item', 'Back or label', 'Any tag, close up', 'Any damage'];

export function CameraView({ scans, progress, loaded, shot, setShot }: Pick<
  Snapshot,
  'scans' | 'progress' | 'loaded'
> & {
  shot: Shot;
  setShot: Dispatch<SetStateAction<Shot>>;
}) {
  const { videoRef, status, dark, torch, toggleTorch, capture, restart } = useCamera();
  const [flash, setFlash] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const libraryRef = useRef<HTMLInputElement>(null);
  const detailsRef = useRef<HTMLDialogElement>(null);

  const patch = (p: Partial<Shot>) => setShot((s) => ({ ...s, ...p }));
  const full = shot.photos.length >= MAX_PHOTOS;
  const price = parsePrice(shot.asking);
  const trouble = status === 'starting' || status === 'live' ? null : TROUBLE[status];
  const priceInvalid = shot.buying && shot.asking.trim() !== '' && price === null;
  const needsPrice = shot.buying && price === null;
  const working = scans.filter(isWorking).length;
  const latest = scans[0]?.thumb;

  const addPhotos = (blobs: Blob[]) =>
    setShot((s) => ({
      ...s,
      photos: [...s.photos, ...blobs.map((blob) => ({ id: crypto.randomUUID(), blob }))].slice(0, MAX_PHOTOS),
    }));

  const snap = async () => {
    setError(null);
    setFlash((n) => n + 1);
    try {
      addPhotos([await capture()]);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'That photo didn’t save. Try again.');
    }
  };

  const pick = async (input: HTMLInputElement) => {
    const files = Array.from(input.files ?? []).slice(0, MAX_PHOTOS - shot.photos.length);
    input.value = '';
    if (files.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      addPhotos(await Promise.all(files.map(preparePhoto)));
    } catch {
      setError('That photo could not be opened. Try a JPEG or PNG.');
    } finally {
      setBusy(false);
    }
  };

  const scan = async () => {
    const photos = shot.photos.map((p) => p.blob);
    // Clear at once so the next item can be photographed. Keep the mode: people
    // work through a pile of one kind.
    setShot({ ...EMPTY_SHOT, buying: shot.buying });
    void navigator.storage?.persist?.();
    const thumb = await makeThumb(photos[0]).catch(() => null);
    await scanStore.add(photos, thumb, {
      askingPrice: shot.buying ? price : null,
      categoryHint: shot.details.category || null,
      conditionHint: shot.details.condition || null,
      note: shot.details.note.trim(),
    });
  };

  const detailCount = [shot.details.category, shot.details.condition, shot.details.note.trim()].filter(Boolean).length;

  return (
    <div className="always-dark bg-ground text-text">
      <div className="mx-auto flex h-dvh min-h-[600px] max-w-lg flex-col px-3 pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(0.75rem,env(safe-area-inset-top))]">
        <input ref={libraryRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => pick(e.target)} />

        <header className="flex items-center justify-between pb-3">
          <h1 className="rounded-lg bg-lemon px-3 py-1.5 font-display text-xl font-extrabold leading-none text-black">
            FlipScanner
          </h1>
          <a href="#/items" className="flex min-h-12 items-center gap-2 rounded-full bg-raised py-1 pl-4 pr-1.5 font-semibold active:scale-95">
            Items
            <span className="relative grid size-9 place-items-center overflow-hidden rounded-full bg-line text-sm">
              {latest ? <BlobImage blob={latest} alt="" className="size-full object-cover" /> : scans.length}
              {working > 0 && <span aria-hidden className="absolute inset-x-0 h-0.5 animate-sweep bg-sky" />}
            </span>
          </a>
        </header>

        <main className="relative min-h-0 flex-1 overflow-hidden rounded-[32px] bg-raised">
          <video ref={videoRef} playsInline muted autoPlay aria-label="Camera" className={`size-full object-cover ${status === 'live' ? '' : 'opacity-0'}`} />
          {flash > 0 && <span key={flash} aria-hidden className="pointer-events-none absolute inset-0 animate-blink bg-white" />}

          {trouble && (
            <div className="absolute inset-0 grid place-content-center gap-3 p-8 text-center">
              <p className="font-display text-2xl font-bold">{trouble.title}</p>
              <p className="text-soft">{trouble.help}</p>
              {status !== 'missing' && <Button variant="lemon" className="mt-2" onClick={restart}>Try again</Button>}
              <Button
                variant={status === 'missing' ? 'lemon' : 'solid'}
                onClick={() => libraryRef.current?.click()}
                disabled={busy || full}
              >
                Choose photos
              </Button>
            </div>
          )}

          <div className="pointer-events-none absolute inset-x-0 top-0 flex flex-col items-end gap-2 p-2 *:pointer-events-auto">
            <div className="w-full">
              {/* Waits for saved items, so an old result never shows up as new. */}
              {loaded && <ScanBanner scans={scans} progress={progress} />}
            </div>
            {torch !== null && (
              <IconButton
                label={torch ? 'Turn light off' : 'Turn light on'}
                aria-pressed={torch}
                onClick={() => void toggleTorch()}
                className={torch ? 'bg-lemon text-black' : 'bg-black/60 text-white'}
              >
                {torch ? <Zap className="size-5" aria-hidden /> : <ZapOff className="size-5" aria-hidden />}
              </IconButton>
            )}
          </div>

          <div className="absolute inset-x-0 bottom-0 p-3">
            {(error || (status === 'live' && !full)) && (
              <p role={error ? 'alert' : undefined} className={`mx-auto mb-3 w-fit rounded-full px-4 py-2 text-[15px] font-semibold ${error ? 'bg-punch text-black' : dark ? 'bg-tang text-black' : 'bg-black/70 text-white'}`}>
                {error ?? (dark ? 'Too dark. Turn on a light' : HINTS[shot.photos.length])}
              </p>
            )}
            {shot.photos.length > 0 && (
              <ul className="flex gap-2" aria-label="Photos of this item">
                {shot.photos.map((p, i) => (
                  <li key={p.id} className="animate-stick">
                    <button
                      type="button"
                      aria-label={`Remove photo ${i + 1}`}
                      onClick={() => patch({ photos: shot.photos.filter((x) => x.id !== p.id) })}
                      className="relative block size-[72px] overflow-hidden rounded-2xl border-[3px] border-white"
                    >
                      <BlobImage blob={p.blob} alt="" className="size-full object-cover" />
                      <span className="absolute right-0 top-0 grid size-6 place-items-center rounded-bl-xl bg-white text-black">
                        <X className="size-4" aria-hidden />
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </main>

        <div className="flex items-center gap-2 py-3">
          <div role="group" aria-label="What are you scanning?" className="flex rounded-full bg-raised p-1">
            {[
              { buying: false, label: 'I own it' },
              { buying: true, label: 'Might buy' },
            ].map((m) => (
              <button
                key={m.label}
                type="button"
                aria-pressed={shot.buying === m.buying}
                onClick={() => patch({ buying: m.buying })}
                className="min-h-11 rounded-full px-4 text-[15px] font-semibold text-soft aria-pressed:bg-white aria-pressed:text-black"
              >
                {m.label}
              </button>
            ))}
          </div>
          {shot.buying ? (
            <label className="relative min-w-0 flex-1">
              <span className="sr-only">Seller&apos;s asking price in dollars</span>
              <span aria-hidden className="pointer-events-none absolute left-4 top-1/2 -translate-y-1/2 text-soft">$</span>
              <input
                inputMode="decimal"
                autoComplete="off"
                placeholder="Asking"
                value={shot.asking}
                aria-invalid={priceInvalid}
                onChange={(e) => patch({ asking: e.target.value })}
                className="min-h-[52px] w-full rounded-full bg-raised pl-8 pr-3 font-semibold placeholder:font-normal placeholder:text-soft aria-[invalid=true]:shadow-[inset_0_0_0_2px_theme(colors.punch)]"
              />
            </label>
          ) : (
            <span className="flex-1" />
          )}
          <IconButton
            label={detailCount ? `Details, ${detailCount} added` : 'Add details'}
            onClick={() => detailsRef.current?.showModal()}
            className={detailCount ? 'bg-white text-black' : 'bg-raised'}
          >
            <SlidersHorizontal className="size-5" aria-hidden />
          </IconButton>
        </div>

        <div className="grid grid-cols-[1fr_auto_1fr] items-center pb-1">
          <IconButton label="Choose from your photos" onClick={() => libraryRef.current?.click()} disabled={busy || full} className="size-14 bg-raised">
            <Images className="size-6" aria-hidden />
          </IconButton>
          <button
            type="button"
            aria-label="Take photo"
            onClick={() => void snap()}
            disabled={status !== 'live' || full}
            className="grid size-20 place-items-center rounded-full border-4 border-white transition-transform active:scale-90 disabled:opacity-40"
          >
            <span className="size-[60px] rounded-full bg-white" />
          </button>
          <div className="justify-self-end">
            <Button
              variant="lemon"
              className="min-h-14 px-6 font-display text-xl font-bold"
              disabled={shot.photos.length === 0 || needsPrice || busy}
              onClick={() => void scan()}
            >
              Scan
            </Button>
          </div>
        </div>
        <p className="sr-only" aria-live="polite">
          {shot.photos.length > 0 && `${shot.photos.length} of ${MAX_PHOTOS} photos taken`}
          {shot.photos.length > 0 && needsPrice && '. Enter the asking price to scan'}
        </p>
      </div>
      <DetailsSheet dialogRef={detailsRef} details={shot.details} onChange={(details) => patch({ details })} />
    </div>
  );
}
