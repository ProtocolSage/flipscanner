const MAX_EDGE = 1600;
const THUMB_EDGE = 240;
/** Leaves room under Vercel's 4.5 MB body limit for the rest of the request. */
const UPLOAD_BUDGET_CHARS = 4_000_000;
const SMALLER: readonly [edge: number, quality: number][] = [
  [1600, 0.7],
  [1280, 0.7],
  [1024, 0.65],
  [800, 0.6],
];

async function encode(source: Blob, maxEdge: number, quality: number): Promise<Blob> {
  const bitmap = await createImageBitmap(source);
  try {
    const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('This browser could not process the photo.');
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return await new Promise<Blob>((resolve, reject) =>
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('This browser could not process the photo.'))),
        'image/jpeg',
        quality
      )
    );
  } finally {
    bitmap.close();
  }
}

export const preparePhoto = (file: Blob) => encode(file, MAX_EDGE, 0.85);
export const makeThumb = (photo: Blob) => encode(photo, THUMB_EDGE, 0.75);

function toBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(',')[1] ?? '');
    reader.onerror = () => reject(new Error('The photo could not be read.'));
    reader.readAsDataURL(blob);
  });
}

/** Encodes photos for upload, shrinking only the ones that would break the limit. */
export async function encodeForUpload(photos: Blob[]) {
  const budget = UPLOAD_BUDGET_CHARS / Math.max(1, photos.length);
  return Promise.all(
    photos.map(async (photo) => {
      let data = await toBase64(photo);
      for (const [edge, quality] of SMALLER) {
        if (data.length <= budget) break;
        data = await toBase64(await encode(photo, edge, quality));
      }
      return { data, mediaType: 'image/jpeg' };
    })
  );
}

export function base64ToBlob(b64: string): Blob {
  const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
  // The API may answer with PNG or JPEG. The first bytes say which.
  return new Blob([bytes], { type: bytes[0] === 0x89 ? 'image/png' : 'image/jpeg' });
}
