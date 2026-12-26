'use client';

import { ChevronLeft, ChevronRight, Share, Sparkles, Trash2, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import type { RefObject } from 'react';
import { scanStore } from '@/hooks/use-scans';
import { ApiFailure, requestBackground } from '@/lib/api-client';
import { base64ToBlob, encodeForUpload } from '@/lib/images';
import { storage } from '@/lib/storage';
import type { PhotoSet } from '@/lib/types';
import { BlobImage, Button, IconButton } from './ui';

export function PhotoViewer({ dialogRef, scanId, itemName }: {
  dialogRef: RefObject<HTMLDialogElement | null>;
  scanId: string;
  itemName: string;
}) {
  const [photos, setPhotos] = useState<PhotoSet | null>(null);
  const [index, setIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const stripRef = useRef<HTMLUListElement>(null);

  useEffect(() => {
    let live = true;
    storage.loadPhotos(scanId).then(
      (p) => live && setPhotos(p ?? null),
      () => live && setMessage('The photos for this item could not be loaded.')
    );
    return () => {
      live = false;
    };
  }, [scanId]);

  const originals = photos?.originals ?? [];
  const edited = photos?.edited ?? [];
  const all = [...originals.map((blob) => ({ blob, ai: false })), ...edited.map((blob) => ({ blob, ai: true }))];
  const at = Math.min(index, Math.max(0, all.length - 1));
  const current = all[at];

  const go = (i: number) => {
    const strip = stripRef.current;
    const slide = strip?.children[i];
    if (strip && slide instanceof HTMLElement) {
      strip.scrollTo({ left: slide.offsetLeft - (strip.clientWidth - slide.offsetWidth) / 2, behavior: 'smooth' });
    }
  };
  const onScroll = () => {
    const strip = stripRef.current;
    if (!strip) return;
    const middle = strip.scrollLeft + strip.clientWidth / 2;
    const slides = Array.from(strip.children).filter((c): c is HTMLElement => c instanceof HTMLElement);
    const found = slides.findIndex((s) => s.offsetLeft + s.offsetWidth > middle);
    if (found >= 0) setIndex(found);
  };

  const save = async (next: PhotoSet) => {
    setPhotos(next);
    await storage.savePhotos(next);
  };

  const share = async () => {
    // Real photos go together. An AI picture only goes when it's the one on screen.
    const chosen = current?.ai ? [current.blob] : originals;
    const base = itemName.replace(/[^\w ]+/g, '').slice(0, 40).trim() || 'item';
    const files = chosen.map((blob, i) => new File([blob], `${base} ${i + 1}.jpg`, { type: blob.type }));
    if (!navigator.canShare?.({ files })) {
      setMessage('This browser can’t share photos. Press and hold a photo to save it.');
      return;
    }
    await navigator.share({ files }).catch(() => undefined); // The user closed the sheet.
  };

  const cleanBackground = async () => {
    if (!photos || !current || current.ai) return;
    setBusy(true);
    setMessage(null);
    try {
      const others = originals.filter((p) => p !== current.blob);
      const images = await encodeForUpload([current.blob, ...others]);
      const { image } = await requestBackground({ images, itemName: itemName.slice(0, 200) });
      await save({ ...photos, edited: [...photos.edited, base64ToBlob(image)] });
      requestAnimationFrame(() => go(all.length)); // One past the old end: the new picture.
    } catch (e) {
      if (e instanceof ApiFailure && e.code === 'locked') scanStore.lock();
      setMessage(e instanceof Error ? e.message : 'The new background could not be made. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const note = current?.ai
    ? 'AI redrew this picture and can get colors or parts wrong. Check it against your real photos before you post it.'
    : message;

  return (
    <dialog ref={dialogRef} aria-label="Photos" className="always-dark m-0 h-dvh max-h-none w-screen max-w-none bg-ground p-0 text-text">
      <div className="flex h-full flex-col pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(0.5rem,env(safe-area-inset-top))]">
        <div className="flex items-center justify-between px-3">
          <IconButton label="Close photos" className="bg-raised" onClick={() => dialogRef.current?.close()}>
            <X className="size-6" aria-hidden />
          </IconButton>
          {all.length > 1 && (
            <div className="flex items-center gap-1">
              <IconButton label="Previous photo" disabled={at === 0} onClick={() => go(at - 1)}>
                <ChevronLeft className="size-7" aria-hidden />
              </IconButton>
              <p aria-live="polite" className="min-w-14 text-center font-semibold tabular-nums">{at + 1} of {all.length}</p>
              <IconButton label="Next photo" disabled={at === all.length - 1} onClick={() => go(at + 1)}>
                <ChevronRight className="size-7" aria-hidden />
              </IconButton>
            </div>
          )}
        </div>
        <ul
          ref={stripRef}
          onScroll={onScroll}
          tabIndex={0}
          aria-label="Photos"
          className="no-scrollbar relative my-3 flex min-h-0 flex-1 snap-x snap-mandatory gap-3 overflow-x-auto px-3"
        >
          {all.map((p, i) => (
            <li key={i} className="relative grid w-full shrink-0 snap-center place-items-center">
              <BlobImage blob={p.blob} alt={`${itemName}, ${p.ai ? 'AI picture' : 'photo'} ${i + 1}`} className="max-h-full max-w-full rounded-[24px] object-contain" />
              {p.ai && <span className="absolute left-3 top-3 rounded-full bg-lemon px-3 py-1 font-semibold text-black">AI picture</span>}
            </li>
          ))}
        </ul>
        {note && (
          <p role="status" className={`mx-3 mb-3 rounded-2xl px-4 py-3 ${current?.ai ? 'bg-tang font-medium text-black' : 'bg-raised'}`}>
            {note}
          </p>
        )}
        <div className="flex justify-center gap-2 px-3">
          <Button onClick={share} disabled={!current}>
            <Share className="size-5" aria-hidden />
            Share
          </Button>
          {current?.ai ? (
            <Button
              onClick={() => photos && void save({ ...photos, edited: photos.edited.filter((b) => b !== current.blob) })}
            >
              <Trash2 className="size-5" aria-hidden />
              Delete this picture
            </Button>
          ) : (
            <Button onClick={cleanBackground} disabled={busy || !current}>
              <Sparkles className="size-5" aria-hidden />
              {busy ? 'Working, about 15 seconds' : 'Clean background'}
            </Button>
          )}
        </div>
      </div>
    </dialog>
  );
}
