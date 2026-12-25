'use client';

import { Share, Sparkles } from 'lucide-react';
import { useEffect, useState } from 'react';
import { requestBackground } from '@/lib/api-client';
import { base64ToBlob, encodeForUpload } from '@/lib/images';
import { storage } from '@/lib/storage';
import type { PhotoSet } from '@/lib/types';
import { BlobImage, Button } from './ui';

export function PhotoStrip({ scanId, itemName, onNeedSignIn }: {
  scanId: string;
  itemName: string;
  onNeedSignIn: (() => void) | null;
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

  if (!photos) return message && <p className="text-mist">{message}</p>;
  const all = [
    ...photos.originals.map((blob) => ({ blob, edited: false })),
    ...photos.edited.map((blob) => ({ blob, edited: true })),
  ];

  const share = async () => {
    const files = all.map((p, i) => new File([p.blob], `${itemName.replace(/[^\w ]+/g, '').slice(0, 40)} ${i + 1}.jpg`, { type: p.blob.type }));
    if (!navigator.canShare?.({ files })) {
      setMessage('This browser can’t share photos. Press and hold a photo to save it.');
      return;
    }
    await navigator.share({ files }).catch(() => undefined); // The user closed the sheet.
  };

  const cleanBackground = async () => {
    if (onNeedSignIn) return onNeedSignIn();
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
      setMessage(e instanceof Error ? e.message : 'The new background could not be made. Try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div>
      <ul className="no-scrollbar -mx-4 flex snap-x snap-mandatory gap-2 overflow-x-auto px-4" aria-label="Photos" tabIndex={0}>
        {all.map((p, i) => (
          <li key={i} className="relative aspect-square w-[78%] max-w-80 shrink-0 snap-center overflow-hidden rounded-xl bg-case">
            <BlobImage blob={p.blob} alt={`${itemName}, photo ${i + 1}`} className="size-full object-contain" />
            {p.edited && <span className="absolute bottom-2 left-2 rounded bg-velvet px-2 py-1 text-sm font-semibold">AI background</span>}
          </li>
        ))}
      </ul>
      <div className="mt-2 flex flex-wrap gap-2">
        <Button variant="quiet" className="-ml-3 px-3" onClick={share}>
          <Share className="size-5" aria-hidden />
          Share photos
        </Button>
        <Button variant="quiet" className="px-3" onClick={cleanBackground} disabled={busy || photos.originals.length === 0}>
          <Sparkles className="size-5" aria-hidden />
          {busy ? 'Making background' : 'Clean background'}
        </Button>
      </div>
      {message && <p role="status" className="mt-1 text-mist">{message}</p>}
    </div>
  );
}
