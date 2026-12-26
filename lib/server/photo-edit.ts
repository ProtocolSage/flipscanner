import 'server-only';
import { z } from 'zod';
import { serverConfig } from './config';
import { UserFacingError } from './errors';
import { postToXai, usd } from './xai';

const EDIT_TIMEOUT_MS = 60_000;

const responseSchema = z.object({
  data: z.array(z.object({ b64_json: z.string() })).min(1),
  usage: z.object({ cost_in_usd_ticks: z.number().nullish() }).nullish(),
});

interface Photo {
  data: string;
  mediaType: string;
}

/**
 * Redraws the first photo on a plain background. The other photos are sent so
 * the model can see parts the first one hides, instead of inventing them.
 */
export async function replaceBackground(
  images: Photo[],
  itemName: string
): Promise<{ image: string; costUsd: number | null }> {
  const others =
    images.length > 1
      ? 'The other images show the same item from other sides. Use them only to get its real colors, materials and hidden parts right. '
      : '';
  try {
    const res = await postToXai(
      '/images/edits',
      {
        model: serverConfig().imageModel,
        prompt:
          `Product photo of: ${itemName}. Edit the first image. Replace only the background with a plain, evenly lit off-white studio surface. ` +
          others +
          'Keep the item exactly as it is: same shape, color, material, text, tags, wear, stains, creases and damage. ' +
          'Do not clean, repair, sharpen or complete any part of it. If a part is outside the frame, leave it outside the frame.',
        images: images.map((i) => ({ type: 'image_url', url: `data:${i.mediaType};base64,${i.data}` })),
        n: 1,
        response_format: 'b64_json',
      },
      AbortSignal.timeout(EDIT_TIMEOUT_MS)
    );
    const { data, usage } = responseSchema.parse(await res.json());
    return { image: data[0].b64_json, costUsd: usd(usage?.cost_in_usd_ticks) };
  } catch (e) {
    if (e instanceof UserFacingError) throw e;
    console.error('[xai] photo edit failed:', e instanceof Error ? e.message : e);
    throw new UserFacingError('provider_error', 'The new background could not be made. Try again.');
  }
}
