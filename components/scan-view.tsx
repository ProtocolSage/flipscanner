'use client';

import { Camera, ImagePlus, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';
import { itemHref } from '@/hooks/use-route';
import { scanStore } from '@/hooks/use-scans';
import type { CategoryId } from '@/lib/analysis';
import { makeThumb, preparePhoto } from '@/lib/images';
import { parsePrice } from '@/lib/pricing';
import type { ScanRecord } from '@/lib/types';
import { ScanRow } from './scan-row';
import { BlobImage, Button, FIELD } from './ui';

const MAX_PHOTOS = 4;

const CATEGORIES: { id: CategoryId; label: string }[] = [
  { id: 'beanie', label: 'Beanie Baby or plush' },
  { id: 'vinyl', label: 'Vinyl record' },
  { id: 'cards', label: 'Trading card' },
  { id: 'toys', label: 'Toy or game' },
  { id: 'books', label: 'Book or comic' },
  { id: 'electronics', label: 'Electronics' },
  { id: 'clothing', label: 'Clothing' },
  { id: 'other', label: 'Something else' },
];
const CONDITIONS = ['Mint', 'Near mint', 'Very good', 'Good', 'Fair', 'Poor'];

export interface ScanForm {
  photos: { id: string; blob: Blob }[];
  asking: string;
  category: CategoryId | '';
  condition: string;
  note: string;
}
export const EMPTY_FORM: ScanForm = { photos: [], asking: '', category: '', condition: '', note: '' };

export function ScanView({ scans, form, setForm, onNeedSignIn }: {
  scans: ScanRecord[];
  form: ScanForm;
  setForm: Dispatch<SetStateAction<ScanForm>>;
  onNeedSignIn: (() => void) | null;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The one scan the user is waiting on, if they haven't started another. */
  const [waitingFor, setWaitingFor] = useState<string | null>(null);
  /** Goes up each time the user starts on another item, so a slow save can't undo it. */
  const startedRef = useRef(0);
  const cameraRef = useRef<HTMLInputElement>(null);
  const libraryRef = useRef<HTMLInputElement>(null);

  const patch = (p: Partial<ScanForm>) => setForm((f) => ({ ...f, ...p }));
  const active = scans.filter((s) => s.state.status !== 'ready');
  const failed = active.filter((s) => s.state.status === 'failed').length;
  const askingInvalid = form.asking.trim() !== '' && parsePrice(form.asking) === null;

  const waitingReady = scans.find((s) => s.id === waitingFor)?.state.status === 'ready';
  useEffect(() => {
    if (waitingFor && waitingReady) window.location.hash = itemHref(waitingFor);
  }, [waitingFor, waitingReady]);

  const startItem = () => {
    startedRef.current += 1;
    setWaitingFor(null);
  };
  const openCamera = () => {
    startItem();
    cameraRef.current?.click();
  };

  const addFiles = async (input: HTMLInputElement) => {
    const files = Array.from(input.files ?? []).slice(0, MAX_PHOTOS - form.photos.length);
    input.value = '';
    if (files.length === 0) return;
    setBusy(true);
    setError(null);
    startItem();
    try {
      const blobs = await Promise.all(files.map(preparePhoto));
      setForm((f) => ({
        ...f,
        photos: [...f.photos, ...blobs.map((blob) => ({ id: crypto.randomUUID(), blob }))].slice(0, MAX_PHOTOS),
      }));
    } catch {
      setError('That photo could not be opened. Try a JPEG or PNG, or take a new one.');
    } finally {
      setBusy(false);
    }
  };

  const submit = async () => {
    if (onNeedSignIn) return onNeedSignIn();
    const photos = form.photos.map((p) => p.blob);
    if (photos.length === 0 || askingInvalid) return;
    const started = startedRef.current;
    setForm(EMPTY_FORM); // Clear at once so the next item can be photographed.
    void navigator.storage?.persist?.();
    const thumb = await makeThumb(photos[0]).catch(() => null);
    const id = await scanStore.add(photos, thumb, {
      askingPrice: parsePrice(form.asking),
      categoryHint: form.category || null,
      conditionHint: form.condition || null,
      note: form.note.trim(),
    });
    if (startedRef.current === started) setWaitingFor(id);
  };

  return (
    <div className="space-y-6">
      <input ref={cameraRef} type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => addFiles(e.target)} />
      <input ref={libraryRef} type="file" accept="image/*" multiple className="hidden" onChange={(e) => addFiles(e.target)} />

      {form.photos.length === 0 ? (
        <div>
          <button
            type="button"
            onClick={openCamera}
            disabled={busy}
            className="relative flex aspect-[4/3] w-full flex-col items-center justify-center gap-3 rounded-2xl bg-case text-paper transition-colors hover:bg-[#1d2751] disabled:opacity-60"
          >
            <Corners />
            <Camera className="size-14 text-foil" strokeWidth={1.4} aria-hidden />
            <span className="font-tag text-4xl font-extrabold leading-none">
              {busy ? 'Opening photo' : 'Photograph an item'}
            </span>
            <span className="max-w-64 text-mist">Front, back, any tag, any damage. Up to 4 photos.</span>
          </button>
          <Button variant="quiet" className="mt-2 w-full" onClick={() => libraryRef.current?.click()} disabled={busy}>
            <ImagePlus className="size-5" aria-hidden />
            Choose from your photos
          </Button>
        </div>
      ) : (
        <form
          className="space-y-5"
          onSubmit={(e) => {
            e.preventDefault();
            void submit();
          }}
        >
          <ul className="grid grid-cols-4 gap-2">
            {form.photos.map((p, i) => (
              <li key={p.id} className="relative aspect-square overflow-hidden rounded-lg bg-case">
                <BlobImage blob={p.blob} alt={`Photo ${i + 1}`} className="size-full object-cover" />
                <button
                  type="button"
                  aria-label={`Remove photo ${i + 1}`}
                  onClick={() => patch({ photos: form.photos.filter((x) => x.id !== p.id) })}
                  className="absolute right-0 top-0 flex size-11 items-start justify-end p-1"
                >
                  <span className="rounded-full bg-velvet p-1"><X className="size-4" aria-hidden /></span>
                </button>
              </li>
            ))}
            {form.photos.length < MAX_PHOTOS && (
              <li>
                <button
                  type="button"
                  onClick={openCamera}
                  disabled={busy}
                  className="flex aspect-square w-full flex-col items-center justify-center gap-1 rounded-lg border border-dashed border-mist text-sm font-semibold text-mist hover:text-paper disabled:opacity-50"
                >
                  <Camera className="size-6" aria-hidden />
                  Add
                </button>
              </li>
            )}
          </ul>

          <div>
            <label htmlFor="asking" className="font-semibold">Seller&apos;s asking price</label>
            <p id="asking-help" className="mb-2 text-mist">
              {askingInvalid ? 'Enter a price like 5 or 12.50.' : 'For something you might buy. Leave it empty for things you own.'}
            </p>
            <div className="relative">
              <span aria-hidden className="absolute left-3 top-1/2 -translate-y-1/2 text-mist">$</span>
              <input
                id="asking"
                inputMode="decimal"
                autoComplete="off"
                aria-describedby="asking-help"
                aria-invalid={askingInvalid}
                value={form.asking}
                onChange={(e) => patch({ asking: e.target.value })}
                className={`${FIELD} pl-7 aria-[invalid=true]:border-coral`}
              />
            </div>
          </div>

          <details className="group rounded-lg border border-seam">
            <summary className="flex min-h-11 cursor-pointer items-center px-3 font-semibold">Add details the photos miss</summary>
            <div className="space-y-4 p-3 pt-1">
              <div className="grid grid-cols-2 gap-3">
                <label className="block font-semibold">
                  Type
                  <select value={form.category} onChange={(e) => patch({ category: e.target.value as ScanForm['category'] })} className={`${FIELD} mt-1 font-normal`}>
                    <option value="">Work it out</option>
                    {CATEGORIES.map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
                  </select>
                </label>
                <label className="block font-semibold">
                  Condition
                  <select value={form.condition} onChange={(e) => patch({ condition: e.target.value })} className={`${FIELD} mt-1 font-normal`}>
                    <option value="">Judge from photos</option>
                    {CONDITIONS.map((c) => <option key={c}>{c}</option>)}
                  </select>
                </label>
              </div>
              <label className="block font-semibold">
                Note
                <input
                  value={form.note}
                  maxLength={300}
                  placeholder="Record plays clean, sleeve has a split"
                  onChange={(e) => patch({ note: e.target.value })}
                  className={`${FIELD} mt-1 font-normal`}
                />
              </label>
            </div>
          </details>

          <Button type="submit" variant="primary" className="min-h-14 w-full text-lg" disabled={busy || askingInvalid}>
            {onNeedSignIn ? 'Sign in to scan' : 'Scan item'}
          </Button>
        </form>
      )}

      {error && <p role="alert" className="rounded-lg border border-coral/60 p-3 text-coral">{error}</p>}

      {active.length > 0 && (
        <section aria-label="In progress">
          <div className="mb-1 flex min-h-11 items-center justify-between">
            <h2 className="text-lg font-bold">In progress</h2>
            {failed > 1 && (
              <Button variant="quiet" className="-mr-3" onClick={() => scanStore.retryFailed()}>
                Try all {failed} again
              </Button>
            )}
          </div>
          <p className="mb-3 text-mist">
            Scans take up to two minutes. Photograph the next item while you wait, and keep this page open.
          </p>
          <ul className="divide-y divide-seam border-y border-seam">
            {active.map((s) => <ScanRow key={s.id} scan={s} />)}
          </ul>
        </section>
      )}
    </div>
  );
}

/** Viewfinder marks. They say "point a camera here" without words. */
function Corners() {
  const base = 'absolute size-9 border-foil';
  return (
    <span aria-hidden>
      <span className={`${base} left-4 top-4 rounded-tl-xl border-l-[3px] border-t-[3px]`} />
      <span className={`${base} right-4 top-4 rounded-tr-xl border-r-[3px] border-t-[3px]`} />
      <span className={`${base} bottom-4 left-4 rounded-bl-xl border-b-[3px] border-l-[3px]`} />
      <span className={`${base} bottom-4 right-4 rounded-br-xl border-b-[3px] border-r-[3px]`} />
    </span>
  );
}
