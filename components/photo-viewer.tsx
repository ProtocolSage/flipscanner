'use client';

import { Share, Sparkles, X } from 'lucide-react';
import { useEffect, useState } from 'react';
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
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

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

  const all = [
    ...(photos?.originals ?? []).map((blob) => ({ blob, edited: false })),
    ...(photos?.edited ?? []).map((blob) => ({ blob, edited: true })),
  ];

  const share = async () => {
    const base = itemName.replace(/[^\w ]+/g, '').slice(0, 40).trim() || 'item';
    const files = all.map((p, i) => new File([p.blob], `${base} ${i + 1}.jpg`, { type: p.blob.type }));
    if (!navigator.canShare?.({ files })) {
      setMessage('This browser can’t share photos. Press and hold a photo to save it.');
      return;
    }
    await navigator.share({ files }).catch(() => undefined); // The user closed the sheet.
  };

  const cleanBackground = async () => {
    if (!photos?.originals[0]) return;
    setBusy(true);
    setMessage(null);
    try {
      const [image] = await encodeForUpload([photos.originals[0]]);
      const { image: b64 } = await requestBackground({ image, itemName: itemName.slice(0, 200) });
      const next = { ...photos, edited: [...photos.edited, base64ToBlob(b64)] };
      setPhotos(next);
      await storage.savePhotos(next);
      setMessage('Added at the end. Compare it with the real photo before you post it. AI can change small details.');
    } catch (e) {
      if (e instanceof ApiFailure && e.code === 'locked') scanStore.lock();
      setMessage(e instanceof Error ? e.message : 'The new background could not be made. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <dialog ref={dialogRef} aria-label="Photos" className="always-dark m-0 h-dvh max-h-none w-screen max-w-none bg-ground p-0 text-text">
      <div className="flex h-full flex-col pb-[max(1rem,env(safe-area-inset-bottom))] pt-[max(0.5rem,env(safe-area-inset-top))]">
        <div className="flex justify-end px-3">
          <IconButton label="Close photos" className="bg-raised" onClick={() => dialogRef.current?.close()}>
            <X className="size-6" aria-hidden />
          </IconButton>
        </div>
        <ul tabIndex={0} aria-label="Photos, swipe for more" className="no-scrollbar my-3 flex min-h-0 flex-1 snap-x snap-mandatory gap-3 overflow-x-auto px-3">
          {all.map((p, i) => (
            <li key={i} className="relative grid w-full shrink-0 snap-center place-items-center">
              <BlobImage blob={p.blob} alt={`${itemName}, photo ${i + 1}`} className="max-h-full max-w-full rounded-[24px] object-contain" />
              {p.edited && <span className="absolute left-3 top-3 rounded-full bg-lemon px-3 py-1 font-semibold text-black">AI background</span>}
            </li>
          ))}
        </ul>
        {message && <p role="status" className="px-5 pb-3 text-center">{message}</p>}
        <div className="flex justify-center gap-2 px-3">
          <Button onClick={share} disabled={all.length === 0}>
            <Share className="size-5" aria-hidden />
            Share
          </Button>
          <Button onClick={cleanBackground} disabled={busy || !photos?.originals[0]}>
            <Sparkles className="size-5" aria-hidden />
            {busy ? 'Working' : 'Clean background'}
          </Button>
        </div>
      </div>
    </dialog>
  );
}
