// TEMPORARY. Compares prompts and settings on real items. Removed before merging.
import { NextResponse } from 'next/server';
import { z } from 'zod';
import { analysisWireSchema, compsWireSchema, identifiedSchema, normalizeComps } from '@/lib/analysis';
import { checkComps } from '@/lib/evidence';
import { completedFields } from '@/lib/partial-json';
import { errorResponse } from '@/lib/server/errors';
import { PRICES_PROMPT, SCAN_PROMPT, buildPricesPrompt, buildScanPrompt } from '@/lib/server/prompt';
import { requireSession } from '@/lib/server/session';
import { answerText, collectSources, postToXai, usd } from '@/lib/server/xai';
import { readEvents } from '@/lib/sse';

export const runtime = 'nodejs';
export const maxDuration = 120;

type Json = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export async function POST(req: Request) {
  try {
    await requireSession();
    const { kind, model, effort, turns, body, urls = [], edits = [] } = (await req.json()) as Json;
    const scan = kind === 'scan';
    const schema = scan ? analysisWireSchema : compsWireSchema;
    const system = (edits as [string, string][]).reduce((s, [a, b]) => s.replace(a, b), scan ? SCAN_PROMPT : PRICES_PROMPT);
    const t0 = Date.now();
    const at = () => Math.round((Date.now() - t0) / 100) / 10;
    const images = scan
      ? [...(body.images ?? []).map((i: Json) => `data:${i.mediaType};base64,${i.data}`), ...urls].map((image_url) => ({ type: 'input_image', image_url, detail: 'high' }))
      : [];
    const user = scan ? buildScanPrompt({ ...body, images }) : buildPricesPrompt(body);
    const res = await postToXai(
      '/responses',
      {
        model, stream: true, store: false, reasoning: { effort },
        input: [{ role: 'system', content: system }, { role: 'user', content: [...images, { type: 'input_text', text: user }] }],
        text: { format: { type: 'json_schema', name: kind, strict: true, schema: z.toJSONSchema(schema as z.ZodType) } },
        ...(turns && { tools: [{ type: 'web_search' }], max_turns: turns, include: ['no_inline_citations', 'web_search_call.action.sources'] }),
      },
      AbortSignal.any([req.signal, AbortSignal.timeout(110_000)])
    );
    let text = '', id = '', first: number | null = null, named: number | null = null, done: Json = {};
    const items: unknown[] = [];
    const steps: string[] = [];
    for await (const raw of readEvents(res.body!)) {
      const e = raw as Json;
      if (e.type === 'response.output_text.delta') {
        first ??= at();
        if (e.item_id !== id) { id = e.item_id; text = ''; }
        text += e.delta;
        if (scan && named === null && identifiedSchema.safeParse(completedFields(text)).success) named = at();
      } else if (e.type === 'response.output_item.done') {
        items.push(e.item);
        const q = e.item?.action?.query ?? e.item?.action?.queries?.join(' + ') ?? e.item?.action?.url;
        if (q) steps.push(`${at()}s ${String(q).slice(0, 80)}`);
      } else if (e.type === 'response.completed' || e.type === 'response.done') done = e.response;
      else if (e.type === 'error' || e.type === 'response.failed' || e.type === 'response.incomplete') return NextResponse.json({ failed: e, at: at() });
    }
    const output = done.output?.length ? done.output : items;
    const value = JSON.parse(answerText(output)) as Json;
    const meta = { first, named, total: at(), cost: usd(done.usage?.cost_in_usd_ticks), out: done.usage?.output_tokens, thinking: done.usage?.output_tokens_details?.reasoning_tokens ?? 0 };
    if (scan) return NextResponse.json({ ...meta, value });
    const sources = collectSources({ output, citations: done.citations });
    const checked = checkComps(normalizeComps(value.comps), sources, body.identification);
    return NextResponse.json({ ...meta, steps, comps: checked.map((c, i) => ({ ...c, claim: value.comps[i]?.differs })) });
  } catch (e) {
    return errorResponse(e);
  }
}
