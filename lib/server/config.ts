import 'server-only';

function positiveInt(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

/** Read per call, so a changed variable never needs a rebuild and tests can set it. */
export function serverConfig() {
  return {
    apiKey: process.env.XAI_API_KEY ?? '',
    /** Names items and writes listings. Several times faster than the careful one. */
    quickModel: process.env.XAI_QUICK_MODEL || 'grok-4.3',
    /** Judges prices, and takes a closer look when the quick one isn't sure. */
    carefulModel: process.env.XAI_CAREFUL_MODEL || 'grok-4.7',
    imageModel: process.env.XAI_IMAGE_MODEL || 'grok-imagine-image-2.0',
    accessCode: (process.env.ACCESS_CODE ?? '').trim(),
    scansPerDay: positiveInt(process.env.SCANS_PER_DAY, 200),
    editsPerDay: positiveInt(process.env.PHOTO_EDITS_PER_DAY, 40),
  };
}
