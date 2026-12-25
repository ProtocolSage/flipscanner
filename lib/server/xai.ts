import 'server-only';
import { z } from 'zod';
import { analysisWireSchema, normalizeAnalysis } from '../analysis';
import { checkComps } from '../evidence';
import type { AnalyzeRequest, AnalyzeResponse } from '../types';
import { serverConfig } from './config';
import { UserFacingError } from './errors';
import { SYSTEM_PROMPT, buildUserPrompt } from './prompt';

const BASE_URL = 'https://api.x.ai/v1';
const SEARCH_TIMEOUT_MS = 110_000;
const FALLBACK_TIMEOUT_MS = 50_000;
const EDIT_TIMEOUT_MS = 60_000;
/** Caps the search loop, and with it the cost of one scan. */
const MAX_SEARCH_TURNS = 6;
const TICKS_PER_USD = 1e10;

const ANALYSIS_JSON_SCHEMA = z.toJSONSchema(analysisWireSchema);

const responseSchema = z.object({
  status: z.string().optional(),
  output: z.array(z.looseObject({ type: z.string() })).default([]),
  citations: z.array(z.string()).nullish(),
  incomplete_details: z.object({ reason: z.string() }).nullish(),
  usage: z.looseObject({ cost_in_usd_ticks: z.number().nullish() }).nullish(),
});
type XaiResponse = z.infer<typeof responseSchema>;

const messageSchema = z.object({
  type: z.literal('message'),
  content: z.array(
    z.looseObject({
      text: z.string().optional(),
      annotations: z.array(z.looseObject({ url: z.string().optional() })).nullish(),
    })
  ),
});

const searchCallSchema = z.object({
  type: z.literal('web_search_call'),
  action: z.looseObject({
    url: z.string().nullish(),
    sources: z.array(z.looseObject({ url: z.string().optional() })).nullish(),
  }),
});

/** Something the no-search attempt might survive. */
class RetryableError extends Error {}

async function post(path: string, body: unknown, timeoutMs: number): Promise<unknown> {
  const { apiKey } = serverConfig();
  if (!apiKey) throw new UserFacingError('not_configured', 'The server has no xAI API key set.');

  let res: Response;
  try {
    res = await fetch(`${BASE_URL}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
    if (res.ok) return await res.json();
  } catch (e) {
    throw new RetryableError(e instanceof Error ? `${e.name}: ${e.message}` : 'network error');
  }

  const detail = (await res.text().catch(() => '')).slice(0, 500);
  console.error(`[xai] ${path} ${res.status}`, detail);
  if (res.status === 401 || res.status === 403) {
    throw new UserFacingError('not_configured', 'xAI rejected the API key, or the account is out of credit.');
  }
  if (res.status === 429) {
    throw new UserFacingError('provider_busy', 'xAI is rate limiting this app. Try again in a minute.');
  }
  throw new RetryableError(`HTTP ${res.status}`);
}

function outputText(res: XaiResponse): string {
  return res.output
    .map((item) => messageSchema.safeParse(item))
    .flatMap((m) => (m.success ? m.data.content : []))
    .map((c) => c.text ?? '')
    .join('');
}

/** Every page the search tool reported, from each place the API puts them. */
export function collectSources(res: XaiResponse): string[] {
  const urls = new Set<string>(res.citations ?? []);
  for (const item of res.output) {
    const message = messageSchema.safeParse(item);
    if (message.success) {
      for (const c of message.data.content) {
        for (const a of c.annotations ?? []) if (a.url) urls.add(a.url);
      }
    }
    const search = searchCallSchema.safeParse(item);
    if (search.success) {
      if (search.data.action.url) urls.add(search.data.action.url);
      for (const s of search.data.action.sources ?? []) if (s.url) urls.add(s.url);
    }
  }
  return [...urls];
}

async function attempt(req: AnalyzeRequest, withSearch: boolean): Promise<AnalyzeResponse> {
  const { model, effort } = serverConfig();
  const raw = await post(
    '/responses',
    {
      model,
      store: false,
      reasoning: { effort: withSearch ? effort : 'low' },
      input: [
        { role: 'system', content: SYSTEM_PROMPT },
        {
          role: 'user',
          content: [
            ...req.images.map((img) => ({
              type: 'input_image',
              image_url: `data:${img.mediaType};base64,${img.data}`,
              detail: 'high',
            })),
            { type: 'input_text', text: buildUserPrompt(req, withSearch) },
          ],
        },
      ],
      text: {
        format: {
          type: 'json_schema',
          name: 'item_analysis',
          strict: true,
          schema: ANALYSIS_JSON_SCHEMA,
        },
      },
      ...(withSearch && {
        tools: [{ type: 'web_search' }],
        max_turns: MAX_SEARCH_TURNS,
        // Inline citation links would land inside the JSON strings.
        include: ['no_inline_citations', 'web_search_call.action.sources'],
      }),
    },
    withSearch ? SEARCH_TIMEOUT_MS : FALLBACK_TIMEOUT_MS
  );

  const res = responseSchema.safeParse(raw);
  if (!res.success) throw new RetryableError('unrecognized response shape');
  if (res.data.incomplete_details) {
    throw new RetryableError(`incomplete: ${res.data.incomplete_details.reason}`);
  }

  let json: unknown;
  try {
    json = JSON.parse(outputText(res.data));
  } catch {
    throw new RetryableError('response was not JSON');
  }
  const parsed = analysisWireSchema.safeParse(json);
  if (!parsed.success) throw new RetryableError(`schema mismatch: ${parsed.error.message.slice(0, 200)}`);

  const analysis = normalizeAnalysis(parsed.data);
  const sources = withSearch ? collectSources(res.data) : [];
  const ticks = res.data.usage?.cost_in_usd_ticks;
  return {
    analysis: { ...analysis, comps: withSearch ? checkComps(analysis.comps, sources) : [] },
    sources,
    searched: withSearch,
    model,
    costUsd: typeof ticks === 'number' ? ticks / TICKS_PER_USD : null,
  };
}

/** Tries with live search, then once without it. The result says which one it was. */
export async function analyzeItem(req: AnalyzeRequest): Promise<AnalyzeResponse> {
  try {
    return await attempt(req, true);
  } catch (e) {
    if (!(e instanceof RetryableError)) throw e;
    console.error('[xai] search attempt failed:', e.message);
  }
  try {
    return await attempt(req, false);
  } catch (e) {
    if (!(e instanceof RetryableError)) throw e;
    console.error('[xai] fallback failed:', e.message);
    throw e.message.startsWith('TimeoutError')
      ? new UserFacingError('timeout', 'The scan took too long. Try again with fewer photos.')
      : new UserFacingError('provider_error', 'xAI could not read this item. Try again.');
  }
}

const editResponseSchema = z.object({
  data: z.array(z.looseObject({ b64_json: z.string().nullish() })).min(1),
  usage: z.looseObject({ cost_in_usd_ticks: z.number().nullish() }).nullish(),
});

export async function replaceBackground(
  image: { data: string; mediaType: string },
  itemName: string,
  background?: string
): Promise<{ image: string; costUsd: number | null }> {
  const scene = background?.trim() || 'a plain, evenly lit off-white studio surface';
  try {
    const raw = await post(
      '/images/edits',
      {
        model: serverConfig().imageModel,
        prompt:
          `Product photo of: ${itemName}. Replace only the background with ${scene}. ` +
          'Keep the item pixel-for-pixel as it is: same shape, color, text, tags, wear, stains, ' +
          'creases and damage. Do not clean, repair, sharpen or complete any part of it.',
        image: { type: 'image_url', url: `data:${image.mediaType};base64,${image.data}` },
        n: 1,
        response_format: 'b64_json',
      },
      EDIT_TIMEOUT_MS
    );
    const parsed = editResponseSchema.safeParse(raw);
    const b64 = parsed.success ? parsed.data.data[0].b64_json : null;
    if (!parsed.success || !b64) throw new RetryableError('no image returned');
    const ticks = parsed.data.usage?.cost_in_usd_ticks;
    return { image: b64, costUsd: typeof ticks === 'number' ? ticks / TICKS_PER_USD : null };
  } catch (e) {
    if (!(e instanceof RetryableError)) throw e;
    console.error('[xai] photo edit failed:', e.message);
    throw new UserFacingError('provider_error', 'The new background could not be made. Try again.');
  }
}
