import 'server-only';

const EFFORTS = ['low', 'medium', 'high'] as const;
export type Effort = (typeof EFFORTS)[number];

const isEffort = (v: string | undefined): v is Effort => EFFORTS.includes(v as Effort);

function positiveInt(value: string | undefined, fallback: number): number {
  const n = Number(value);
  return Number.isInteger(n) && n > 0 ? n : fallback;
}

/** Read per call, so a changed variable never needs a rebuild and tests can set it. */
export function serverConfig() {
  const effort = process.env.XAI_REASONING_EFFORT;
  return {
    apiKey: process.env.XAI_API_KEY ?? '',
    model: process.env.XAI_MODEL || 'grok-4.7',
    imageModel: process.env.XAI_IMAGE_MODEL || 'grok-imagine-image-2.0',
    effort: isEffort(effort) ? effort : ('low' as const),
    accessCode: (process.env.ACCESS_CODE ?? '').trim(),
    scansPerDay: positiveInt(process.env.SCANS_PER_DAY, 200),
    editsPerDay: positiveInt(process.env.PHOTO_EDITS_PER_DAY, 40),
  };
}
