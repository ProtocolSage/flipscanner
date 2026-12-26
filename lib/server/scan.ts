import 'server-only';
import {
  analysisWireSchema,
  compsWireSchema,
  identifiedSchema,
  normalizeAnalysis,
  normalizeComps,
  normalizeIdentified,
} from '../analysis';
import { checkComps } from '../evidence';
import { completedFields } from '../partial-json';
import type { AnalyzeRequest, PriceNews, PriceRequest, PriceResult, ScanNews, ScanResult } from '../types';
import { serverConfig } from './config';
import { PRICES_PROMPT, SCAN_PROMPT, buildPricesPrompt, buildScanPrompt } from './prompt';
import { askGrok, type SearchAction } from './xai';

const QUICK_TIMEOUT_MS = 45_000;
const CLOSER_TIMEOUT_MS = 90_000;
const PRICES_TIMEOUT_MS = 60_000;
/**
 * Rounds of searching. One round of parallel searches already finds the item
 * itself. Measured, every further round added 10 to 20 seconds and 5 cents.
 */
const SEARCH_TURNS = 1;

/** Looks at the photos: names the item, then writes the listing. */
export async function scanItem(
  req: AnalyzeRequest,
  send: (news: ScanNews) => void,
  signal: AbortSignal
): Promise<ScanResult> {
  const { quickModel, carefulModel } = serverConfig();
  const closer = req.closer === true;
  const model = closer ? carefulModel : quickModel;
  let named = false;
  const { value, costUsd } = await askGrok({
    label: 'scan',
    model,
    effort: closer ? 'medium' : 'low',
    system: SCAN_PROMPT,
    content: [
      ...req.images.map((img) => ({
        type: 'input_image',
        image_url: `data:${img.mediaType};base64,${img.data}`,
        detail: 'high',
      })),
      { type: 'input_text', text: buildScanPrompt(req) },
    ],
    schema: analysisWireSchema,
    timeoutMs: closer ? CLOSER_TIMEOUT_MS : QUICK_TIMEOUT_MS,
    signal,
    onStart: () => send({ type: 'looking' }),
    onText: (text) => {
      if (named) return;
      const item = identifiedSchema.safeParse(completedFields(text));
      if (!item.success) return;
      named = true;
      send({ type: 'identified', item: normalizeIdentified(item.data) });
    },
  });
  return { analysis: normalizeAnalysis(value), model, closer, costUsd };
}

function newsFrom(action: SearchAction): PriceNews | null {
  const query = action.query || action.queries?.[0];
  if (query) return { type: 'searching', query };
  if (!action.url) return null;
  try {
    return { type: 'reading', site: new URL(action.url).hostname.replace(/^www\./, '') };
  } catch {
    return null;
  }
}

/** Searches the web for prices of an item that is already named. */
export async function findPrices(
  req: PriceRequest,
  send: (news: PriceNews) => void,
  signal: AbortSignal
): Promise<PriceResult> {
  const { carefulModel } = serverConfig();
  const { value, sources, costUsd } = await askGrok({
    label: 'prices',
    model: carefulModel,
    effort: 'low',
    system: PRICES_PROMPT,
    content: [{ type: 'input_text', text: buildPricesPrompt(req) }],
    schema: compsWireSchema,
    timeoutMs: PRICES_TIMEOUT_MS,
    signal,
    searchTurns: SEARCH_TURNS,
    onSearch: (action) => {
      const news = newsFrom(action);
      if (news) send(news);
    },
  });
  return { comps: checkComps(normalizeComps(value.comps), sources), costUsd };
}
