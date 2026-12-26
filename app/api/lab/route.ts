// TEMPORARY. Times models on real photos. Removed before merging.
import { NextResponse } from 'next/server';
import { analysisWireSchema, compsWireSchema, identifiedSchema } from '@/lib/analysis';
import { checkComps } from '@/lib/evidence';
import { completedFields } from '@/lib/partial-json';
import { errorResponse } from '@/lib/server/errors';
import { PRICES_PROMPT, SCAN_PROMPT, buildPricesPrompt, buildScanPrompt } from '@/lib/server/prompt';
import { requireSession } from '@/lib/server/session';
import { askGrok } from '@/lib/server/xai';

export const runtime = 'nodejs';
export const maxDuration = 120;

export async function POST(req: Request) {
  try {
    await requireSession();
    const { kind, model, effort, turns, body } = await req.json();
    const t0 = Date.now();
    const at = () => Math.round((Date.now() - t0) / 100) / 10;
    let named: number | null = null;
    const steps: string[] = [];
    const common = { model, effort, timeoutMs: 110_000, signal: req.signal };
    if (kind === 'scan') {
      const a = await askGrok({
        ...common, label: 'scan', system: SCAN_PROMPT, schema: analysisWireSchema,
        content: [...body.images.map((i: { mediaType: string; data: string }) => ({ type: 'input_image', image_url: `data:${i.mediaType};base64,${i.data}`, detail: 'high' })), { type: 'input_text', text: buildScanPrompt(body) }],
        onText: (t) => { if (named === null && identifiedSchema.safeParse(completedFields(t)).success) named = at(); },
      });
      const v = a.value;
      return NextResponse.json({ named, total: at(), cost: a.costUsd, name: v.identification, est: [v.estimate.low, v.estimate.high], title: v.listing.title, flaws: v.condition.flaws, desc: v.listing.description.length, q: v.searchQuery });
    }
    const a = await askGrok({
      ...common, label: 'prices', system: PRICES_PROMPT, schema: compsWireSchema, searchTurns: turns,
      content: [{ type: 'input_text', text: buildPricesPrompt(body) }],
      onSearch: (s) => { const x = s.query || s.queries?.join(' + ') || s.url; if (x) steps.push(`${at()}s ${x.slice(0, 70)}`); },
    });
    return NextResponse.json({ total: at(), cost: a.costUsd, steps: [...new Set(steps)], comps: checkComps(a.value.comps, a.sources).map((c) => [c.price, c.kind, c.match, c.sourced, c.source, c.title.slice(0, 60)]) });
  } catch (e) {
    return errorResponse(e);
  }
}
