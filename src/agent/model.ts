import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { wrapLanguageModel, type LanguageModelMiddleware } from 'ai';
import { z } from 'zod';
import type { Identity } from '../types.ts';
import type { Failure, RunLog } from './log.ts';
import { IdentityLeak, leaks, maskingMiddleware } from './mask.ts';

/**
 * The neutral labels a recording set is filed and hashed under (spec 012, decision 1a): committed files never name a
 * model. `hand-authored` is the demo's hand-written replies, so only replay may use it.
 */
const LABELS = ['hand-authored', 'small', 'mid', 'large'] as const;
export type Label = (typeof LABELS)[number];

/** ADR 0008. Replay needs no endpoint, so only record and live carry one, with the endpoint's own model id. */
export type Settings =
  | { readonly mode: 'replay'; readonly model: Label }
  | {
      readonly mode: 'record' | 'live';
      readonly model: Exclude<Label, 'hand-authored'>;
      readonly endpointModel: string;
      readonly baseURL: string;
      readonly apiKey: string;
    };

type Env = Readonly<Record<string, string | undefined>>;
type BaseModel = Parameters<typeof wrapLanguageModel>[0]['model'];
type GenerateResult = Awaited<ReturnType<NonNullable<LanguageModelMiddleware['wrapGenerate']>>>;

/** Unset, the label is the one the committed hand-authored recordings are keyed by (QUESTIONS.md, model ids). */
export function settingsFrom(env: Env): Settings {
  const mode = env.DOSE_DESK_MODE ?? 'replay';
  const model = env.DOSE_DESK_MODEL ?? 'hand-authored';
  // Checked before anything is read or written, so a label can never name a path or a model.
  if (!isLabel(model)) throw new Error(`DOSE_DESK_MODEL must be one of ${LABELS.join(', ')}`);
  if (mode === 'replay') return { mode, model };
  if (mode !== 'record' && mode !== 'live') throw new Error(`DOSE_DESK_MODE must be replay, record or live, not ${mode}`);
  if (model === 'hand-authored') throw new Error(`DOSE_DESK_MODE=${mode} can't use the hand-authored label: it is for replay only`);
  const { DOSE_DESK_BASE_URL: baseURL, DOSE_DESK_API_KEY: apiKey, DOSE_DESK_ENDPOINT_MODEL: endpointModel } = env;
  if (!apiKey) throw new Error(`DOSE_DESK_MODE=${mode} needs DOSE_DESK_API_KEY`);
  if (!baseURL) throw new Error(`DOSE_DESK_MODE=${mode} needs DOSE_DESK_BASE_URL`);
  if (!endpointModel) throw new Error(`DOSE_DESK_MODE=${mode} needs DOSE_DESK_ENDPOINT_MODEL`);
  return { mode, model, endpointModel, baseURL, apiKey };
}

const isLabel = (value: string): value is Label => (LABELS as readonly string[]).includes(value);

type Transport = { readonly recordings: string; readonly identity: Identity; readonly log: RunLog; readonly fetch?: typeof fetch };

/**
 * The SDK model for one case, in spec 005's call order: masking and the leak scan run first, in every mode; then the
 * masked request is hashed and looked up (replay), sent and saved (record) or sent (live); then the call is logged.
 * Always a model object: a string id would resolve through the SDK's hosted gateway.
 */
export function modelFor(settings: Settings, { recordings, identity, log, fetch }: Transport) {
  const { mode, model } = settings;
  // One case folder, one recording run (spec 012 check 2): a retry never mixes its calls with a failed attempt's.
  if (mode === 'record' && existsSync(recordings) && readdirSync(recordings).length > 0) {
    throw new Error('The recordings folder already holds recordings; record into an empty one');
  }
  const transport: LanguageModelMiddleware = {
    specificationVersion: 'v4',
    wrapGenerate: async ({ doGenerate, params }) => {
      // A tool's wording is part of what the model is asked, so its description is hashed with its schema (ADR 0008).
      const tools = params.tools?.map((tool) =>
        'inputSchema' in tool ? { name: tool.name, description: tool.description, inputSchema: tool.inputSchema } : { name: tool.name },
      );
      const request = { prompt: params.prompt, tools };
      const hash = createHash('sha256')
        .update(JSON.stringify({ model, ...request }))
        .digest('hex');
      const file = join(recordings, `${hash}.json`);
      const started = performance.now();
      // Every failure leaves its run one line with a fixed reason, never the raw error, which could quote a value.
      const fail: Fail = (reason, error) => {
        log({ event: 'failed', reason, mode, model, hash, latencyMs: performance.now() - started });
        throw error;
      };
      const reply =
        settings.mode === 'replay' ? replayed(file, hash, fail) : Reply.safeParse(await sent(doGenerate, identity, settings.endpointModel, fail)).data;
      if (!reply) return fail('endpoint_error', new Error('The model endpoint replied in a shape this project does not read'));
      const response = asRead(reply);
      // The reply as given and the reply as the caller reads it are both scanned: either can hold a value the other splits.
      if (leaks(reply, identity) || leaks(response, identity)) fail('identity_leak', new IdentityLeak('model response'));
      if (mode === 'record') {
        const written = `${JSON.stringify(response, null, 2)}\n`;
        attempt(
          () => {
            mkdirSync(recordings, { recursive: true });
            writeFileSync(file, written);
          },
          () => fail('write_failed', new Error(`Recording ${hash} could not be written to ${recordings}`)),
        );
      }
      log({ event: 'model_call', mode, model, hash, latencyMs: performance.now() - started, usage: response.usage, request });
      return response;
    },
  };
  const blocked = () => log({ event: 'blocked', reason: 'identity_leak' });
  return wrapLanguageModel({ model: baseModel(settings, fetch), middleware: [maskingMiddleware(identity, blocked), transport] });
}

type Fail = (reason: Failure, error: Error) => never;

function replayed(file: string, hash: string, fail: Fail): z.infer<typeof Reply> {
  if (!existsSync(file)) return fail('missing_recording', new Error(`No recording for request ${hash}`));
  return attempt(
    () => Reply.parse(JSON.parse(readFileSync(file, 'utf8'))),
    () => fail('bad_recording', new Error(`Recording ${hash} is not a valid model response`)),
  );
}

/** Runs a file step whose own error could quote the file's contents, so only the caller's failure surfaces. */
function attempt<T>(step: () => T, failed: () => never): T {
  try {
    return step();
  } catch {
    return failed();
  }
}

/**
 * An endpoint error may echo the request or the provider's records, so only its message passes, and only if it holds
 * no identity value and not the endpoint id, which endpoints name in their errors and which stays in the local .env
 * (spec 012, decision 1a). The original error is dropped, not kept as a cause: its response body could carry any value.
 */
const sent = (doGenerate: () => PromiseLike<GenerateResult>, identity: Identity, endpointModel: string, fail: Fail): Promise<GenerateResult> =>
  Promise.resolve(doGenerate()).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    if (leaks(message, identity)) return fail('endpoint_error', new Error('The model endpoint failed; its error held an identity value and was withheld.'));
    if (message.includes(endpointModel))
      return fail('endpoint_error', new Error('The model endpoint failed; its error named the endpoint id and was withheld.'));
    return fail('endpoint_error', new Error(message));
  });

// JSON drops an undefined key, so a recording may omit it; the pass-through transform keeps the key required in the
// parsed type, as the SDK's types want.
const tokens = z
  .number()
  .optional()
  .transform((count) => count);
const text = <T extends string>(type: T) => z.object({ type: z.literal(type), text: z.string() });

/**
 * The response shape this project consumes, and nothing more: unknown keys are stripped, so a provider's extra usage
 * fields or metadata are never saved, logged or returned, and a recording of any other shape fails at the boundary.
 */
const Reply = z.object({
  content: z.array(
    z.discriminatedUnion('type', [
      text('text'),
      text('reasoning'),
      z.object({ type: z.literal('tool-call'), toolCallId: z.string(), toolName: z.string(), input: z.string() }),
    ]),
  ),
  finishReason: z.object({
    unified: z.enum(['stop', 'length', 'content-filter', 'tool-calls', 'error', 'interrupted', 'other']),
    raw: z
      .string()
      .optional()
      .transform((raw) => raw),
  }),
  usage: z.object({
    inputTokens: z.object({ total: tokens, noCache: tokens, cacheRead: tokens, cacheWrite: tokens }),
    outputTokens: z.object({ total: tokens, text: tokens, reasoning: tokens }),
  }),
  warnings: z.array(
    z.discriminatedUnion('type', [
      z.object({ type: z.enum(['unsupported', 'compatibility']), feature: z.string(), details: z.string().optional() }),
      z.object({ type: z.literal('deprecated'), setting: z.string(), message: z.string() }),
      z.object({ type: z.literal('other'), message: z.string() }),
    ]),
  ),
});

/**
 * The reply reduced to exactly what the caller reads: its text parts joined into one string, then each tool call.
 * Reasoning is dropped, so it is never saved, logged or returned, and the scan sees the text as the caller will.
 */
function asRead({ content, ...reply }: z.infer<typeof Reply>): GenerateResult {
  const text = content.flatMap((part) => (part.type === 'text' ? [part.text] : [])).join('');
  const toolCalls = content.filter((part) => part.type === 'tool-call');
  return { ...reply, content: [...(text ? [{ type: 'text' as const, text }] : []), ...toolCalls] };
}

/** In replay nothing may reach a network, so the adapter is never built and the base model refuses every call. */
function baseModel(settings: Settings, fetch: typeof globalThis.fetch | undefined): BaseModel {
  if (settings.mode !== 'replay') {
    return createOpenAICompatible({ name: 'endpoint', baseURL: settings.baseURL, apiKey: settings.apiKey, fetch })(settings.endpointModel);
  }
  const refuse = () => {
    throw new Error('Replay never calls a model');
  };
  return { specificationVersion: 'v4', provider: 'replay', modelId: settings.model, supportedUrls: {}, doGenerate: refuse, doStream: refuse };
}
