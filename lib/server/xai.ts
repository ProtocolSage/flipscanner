import 'server-only';
import { z } from 'zod';
import { readEvents } from '../sse';
import { serverConfig } from './config';
import { UserFacingError } from './errors';

const BASE_URL = 'https://api.x.ai/v1';
const TICKS_PER_USD = 1e10;

export const usd = (ticks: number | null | undefined): number | null =>
  typeof ticks === 'number' ? ticks / TICKS_PER_USD : null;

/** xAI answered, but not with something usable, or it didn't answer at all. */
export class XaiFailure extends Error {}

const isTimeout = (e: unknown) => e instanceof Error && e.name === 'TimeoutError';

export async function postToXai(path: string, body: unknown, signal: AbortSignal): Promise<Response> {
  const { apiKey } = serverConfig();
  if (!apiKey) throw new UserFacingError('not_configured', 'The server has no xAI API key set.');

  const send = () =>
    fetch(`${BASE_URL}${path}`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      signal,
    });
  let res = await send();
  if (res.status >= 500) res = await send(); // Overload errors usually pass at once.
  if (res.ok) return res;

  const detail = (await res.text().catch(() => '')).slice(0, 500);
  console.error(`[xai] ${path} ${res.status}`, detail);
  if (res.status === 401 || res.status === 403) {
    throw new UserFacingError('not_configured', 'xAI rejected the API key, or the account is out of credit.');
  }
  if (res.status === 429) {
    throw new UserFacingError('provider_busy', 'xAI is rate limiting this app. Try again in a minute.');
  }
  throw new XaiFailure(`HTTP ${res.status}`);
}

// The parts of the Responses API stream this app reads. Unknown events and
// fields are ignored, so an addition on xAI's side can't break a scan.

const messageSchema = z.object({
  type: z.literal('message'),
  /** Grok narrates ("I'll search for that") in `commentary` messages of their own. */
  phase: z.string().nullish(),
  content: z.array(
    z.object({
      text: z.string().nullish(),
      annotations: z.array(z.object({ url: z.string().optional() })).nullish(),
    })
  ),
});

const searchActionSchema = z.object({
  type: z.string().optional(),
  query: z.string().nullish(),
  queries: z.array(z.string()).nullish(),
  url: z.string().nullish(),
  sources: z.array(z.object({ url: z.string().optional() })).nullish(),
});
export type SearchAction = z.infer<typeof searchActionSchema>;

const searchSchema = z.object({ type: z.literal('web_search_call'), action: searchActionSchema });
const outputSchema = z.array(z.unknown());

const completedSchema = z.object({
  output: outputSchema.default([]),
  citations: z.array(z.string()).nullish(),
  usage: z
    .object({
      cost_in_usd_ticks: z.number().nullish(),
      input_tokens: z.number().optional(),
      output_tokens: z.number().optional(),
      output_tokens_details: z.object({ reasoning_tokens: z.number().optional() }).nullish(),
    })
    .nullish(),
});
type Completed = z.infer<typeof completedSchema>;

const eventSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('response.created') }),
  z.object({ type: z.literal('response.output_item.added'), item: z.unknown() }),
  z.object({ type: z.literal('response.output_item.done'), item: z.unknown() }),
  z.object({ type: z.literal('response.output_text.delta'), item_id: z.string(), delta: z.string() }),
  z.object({ type: z.literal('response.completed'), response: completedSchema }),
  z.object({ type: z.literal('response.done'), response: completedSchema }),
  z.object({
    type: z.literal('response.incomplete'),
    response: z.object({ incomplete_details: z.object({ reason: z.string() }).nullish() }),
  }),
  z.object({
    type: z.literal('response.failed'),
    response: z.object({ error: z.object({ message: z.string() }).nullish() }),
  }),
  z.object({ type: z.literal('error'), message: z.string() }),
]);

const textOf = (message: z.infer<typeof messageSchema>) => message.content.map((c) => c.text ?? '').join('');

/** The answer is the last thing said that isn't narration. */
export function answerText(output: unknown[]): string {
  const messages = output
    .map((item) => messageSchema.safeParse(item))
    .flatMap((m) => (m.success && textOf(m.data).trim() ? [m.data] : []));
  const answers = messages.filter((m) => m.phase !== 'commentary');
  const last = (answers.length > 0 ? answers : messages).at(-1);
  return last ? textOf(last) : '';
}

/** Every page the search tool reported, from each place the API puts them. */
export function collectSources({ output, citations }: Pick<Completed, 'output' | 'citations'>): string[] {
  const urls = new Set<string>(citations ?? []);
  for (const item of output) {
    const message = messageSchema.safeParse(item);
    if (message.success) {
      for (const c of message.data.content) for (const a of c.annotations ?? []) if (a.url) urls.add(a.url);
    }
    const search = searchSchema.safeParse(item);
    if (search.success) {
      if (search.data.action.url) urls.add(search.data.action.url);
      for (const s of search.data.action.sources ?? []) if (s.url) urls.add(s.url);
    }
  }
  return [...urls];
}

interface Question<T> {
  /** Names the request in the log. */
  label: string;
  model: string;
  /** How long it thinks first. Every model on the current list accepts these. */
  effort: 'low' | 'medium';
  system: string;
  content: unknown[];
  schema: z.ZodType<T>;
  timeoutMs: number;
  signal: AbortSignal;
  /** Turns web search on and caps its rounds, and with them the time and cost. */
  searchTurns?: number;
  onStart?: () => void;
  /** The answer so far, each time more of it arrives. */
  onText?: (text: string) => void;
  onSearch?: (action: SearchAction) => void;
}

export interface Answer<T> {
  value: T;
  sources: string[];
  costUsd: number | null;
}

/** Asks Grok for JSON in a given shape and follows the answer as it's written. */
export async function askGrok<T>(q: Question<T>): Promise<Answer<T>> {
  const started = Date.now();
  const seconds = () => ((Date.now() - started) / 1000).toFixed(1);
  let firstText = '';
  let usage: Completed['usage'];

  const log = (outcome: string) => {
    const tokens = usage
      ? ` in=${usage.input_tokens} out=${usage.output_tokens} thinking=${usage.output_tokens_details?.reasoning_tokens ?? 0} cost=$${usd(usage.cost_in_usd_ticks) ?? '?'}`
      : '';
    const line = `[xai] ${q.label} ${outcome} in ${seconds()}s, first text ${firstText || 'never'}, ${q.model} ${q.effort}${tokens}`;
    if (outcome === 'ok') console.log(line);
    else console.error(line);
  };

  try {
    const res = await postToXai(
      '/responses',
      {
        model: q.model,
        stream: true,
        store: false,
        // Left out, grok-4.7 thinks at its highest setting.
        reasoning: { effort: q.effort },
        input: [
          { role: 'system', content: q.system },
          { role: 'user', content: q.content },
        ],
        text: {
          format: { type: 'json_schema', name: q.label, strict: true, schema: z.toJSONSchema(q.schema) },
        },
        ...(q.searchTurns && {
          tools: [{ type: 'web_search' }],
          max_turns: q.searchTurns,
          // Inline citation links would land inside the JSON strings.
          include: ['no_inline_citations', 'web_search_call.action.sources'],
        }),
      },
      AbortSignal.any([q.signal, AbortSignal.timeout(q.timeoutMs)])
    );
    if (!res.body) throw new XaiFailure('empty response');

    const items: unknown[] = [];
    let completed: Completed | null = null;
    let text = '';
    let textId = '';
    for await (const raw of readEvents(res.body)) {
      const parsed = eventSchema.safeParse(raw);
      if (!parsed.success) continue;
      const event = parsed.data;
      switch (event.type) {
        case 'response.created':
          q.onStart?.();
          break;
        case 'response.output_text.delta':
          firstText ||= `${seconds()}s`;
          if (event.item_id !== textId) {
            textId = event.item_id;
            text = '';
          }
          text += event.delta;
          q.onText?.(text);
          break;
        case 'response.output_item.added':
        case 'response.output_item.done': {
          if (event.type === 'response.output_item.done') items.push(event.item);
          const search = searchSchema.safeParse(event.item);
          if (search.success) q.onSearch?.(search.data.action);
          break;
        }
        case 'response.completed':
        case 'response.done':
          completed = event.response;
          break;
        case 'response.incomplete':
          throw new XaiFailure(`incomplete: ${event.response.incomplete_details?.reason ?? 'no reason given'}`);
        case 'response.failed':
          throw new XaiFailure(`failed: ${event.response.error?.message ?? 'no reason given'}`);
        case 'error':
          throw new XaiFailure(event.message);
      }
    }

    usage = completed?.usage;
    const output = completed?.output.length ? completed.output : items;
    const answer = answerText(output);
    let json: unknown;
    try {
      json = JSON.parse(answer);
    } catch {
      throw new XaiFailure(`the answer was not JSON (${answer.length} characters, ${output.length} items)`);
    }
    const value = q.schema.safeParse(json);
    if (!value.success) throw new XaiFailure(`the answer had the wrong shape: ${value.error.message.slice(0, 200)}`);
    log('ok');
    return {
      value: value.data,
      sources: collectSources({ output, citations: completed?.citations }),
      costUsd: usd(usage?.cost_in_usd_ticks),
    };
  } catch (e) {
    if (q.signal.aborted) {
      log('cancelled');
      throw e;
    }
    log(isTimeout(e) ? 'timed out' : `failed (${e instanceof Error ? e.message : String(e)})`);
    if (e instanceof UserFacingError) throw e;
    if (isTimeout(e)) throw new UserFacingError('timeout', 'Grok took too long to answer. Try again.');
    throw new UserFacingError('provider_error', 'Grok did not give a usable answer. Try again.');
  }
}
