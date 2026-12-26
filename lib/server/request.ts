import 'server-only';
import { z } from 'zod';
import { CATEGORY_IDS } from '../analysis';
import { UserFacingError } from './errors';

/** Vercel rejects function bodies over 4.5 MB, so anything larger is a mistake. */
const MAX_BODY_BYTES = 4_500_000;

const imageSchema = z.object({
  mediaType: z.enum(['image/jpeg', 'image/png', 'image/webp']),
  data: z.base64().min(100),
});

export const analyzeRequestSchema = z.object({
  images: z.array(imageSchema).min(1).max(4),
  categoryHint: z.enum(CATEGORY_IDS).optional(),
  conditionHint: z.string().max(40).optional(),
  note: z.string().max(300).optional(),
  closer: z.boolean().optional(),
});

const shortText = z.string().max(300);

export const priceRequestSchema = z.object({
  identification: z.object({
    name: shortText.min(1),
    maker: shortText,
    year: shortText,
    variant: shortText,
    // Items saved by an earlier build don't have these.
    color: shortText.default(''),
    material: shortText.default(''),
    look: shortText.default(''),
    confidence: z.number(),
    nextPhoto: shortText.nullable(),
  }),
  category: z.enum(CATEGORY_IDS),
  searchQuery: shortText.min(1),
  conditionHint: z.string().max(40).optional(),
  note: shortText.optional(),
});

/** The first photo is the one to edit. The rest only show what the item really looks like. */
export const editRequestSchema = z.object({
  images: z.array(imageSchema).min(1).max(4),
  itemName: z.string().max(200),
});

export const sessionRequestSchema = z.object({ code: z.string().min(1).max(200) });

export async function readBody<T>(
  req: Request,
  schema: z.ZodType<T>,
  invalid = 'Add one to four JPEG, PNG or WebP photos.'
): Promise<T> {
  if (!req.headers.get('content-type')?.includes('application/json')) {
    throw new UserFacingError('bad_request', 'The request must be JSON.');
  }
  const text = await req.text();
  if (text.length > MAX_BODY_BYTES) {
    throw new UserFacingError('bad_request', 'The photos are too large. Use fewer or smaller photos.');
  }
  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch {
    throw new UserFacingError('bad_request', 'The request could not be read.');
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new UserFacingError('bad_request', invalid);
  }
  return parsed.data;
}
