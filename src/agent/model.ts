import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { wrapLanguageModel, type LanguageModelMiddleware } from 'ai';
import type { Identity } from '../types.ts';
import type { RunLog } from './log.ts';
import { IdentityLeak, leaks, maskingMiddleware } from './mask.ts';

/** ADR 0008. Replay needs no endpoint, so only record and live carry one. */
export type Settings =
  | { readonly mode: 'replay'; readonly model: string }
  | { readonly mode: 'record' | 'live'; readonly model: string; readonly baseURL: string; readonly apiKey: string };

type Env = Readonly<Record<string, string | undefined>>;
type BaseModel = Parameters<typeof wrapLanguageModel>[0]['model'];
type GenerateResult = Awaited<ReturnType<NonNullable<LanguageModelMiddleware['wrapGenerate']>>>;

/** Unset, the model id is the one the committed hand-authored recordings are keyed by (QUESTIONS.md, model ids). */
export function settingsFrom(env: Env): Settings {
  const mode = env.DOSE_DESK_MODE ?? 'replay';
  const model = env.DOSE_DESK_MODEL ?? 'hand-authored';
  if (mode === 'replay') return { mode, model };
  if (mode !== 'record' && mode !== 'live') throw new Error(`DOSE_DESK_MODE must be replay, record or live, not ${mode}`);
  const { DOSE_DESK_BASE_URL: baseURL, DOSE_DESK_API_KEY: apiKey } = env;
  if (!apiKey) throw new Error(`DOSE_DESK_MODE=${mode} needs DOSE_DESK_API_KEY`);
  if (!baseURL) throw new Error(`DOSE_DESK_MODE=${mode} needs DOSE_DESK_BASE_URL`);
  return { mode, model, baseURL, apiKey };
}

type Transport = { readonly recordings: string; readonly identity: Identity; readonly log: RunLog; readonly fetch?: typeof fetch };

/**
 * The SDK model for one case, in spec 005's call order: masking and the leak scan run first, in every mode; then the
 * masked request is hashed and looked up (replay), sent and saved (record) or sent (live); then the call is logged.
 * Always a model object: a string id would resolve through the SDK's hosted gateway.
 */
export function modelFor(settings: Settings, { recordings, identity, log, fetch }: Transport) {
  const { mode, model } = settings;
  const transport: LanguageModelMiddleware = {
    specificationVersion: 'v4',
    wrapGenerate: async ({ doGenerate, params }) => {
      const tools = params.tools?.map((tool) => ('inputSchema' in tool ? { name: tool.name, inputSchema: tool.inputSchema } : { name: tool.name }));
      const request = { prompt: params.prompt, tools };
      const hash = createHash('sha256')
        .update(JSON.stringify({ model, ...request }))
        .digest('hex');
      const file = join(recordings, `${hash}.json`);
      const started = performance.now();
      if (mode === 'replay' && !existsSync(file)) {
        log({ event: 'missing_recording', mode, model, hash });
        throw new Error(`No recording for request ${hash}`);
      }
      const response = replyOf(mode === 'replay' ? (JSON.parse(readFileSync(file, 'utf8')) as GenerateResult) : await sent(doGenerate, identity));
      if (leaks(response, identity)) throw new IdentityLeak('response');
      if (mode === 'record') writeFileSync(file, `${JSON.stringify(response, null, 2)}\n`);
      log({ event: 'model_call', mode, model, hash, latencyMs: performance.now() - started, usage: response.usage, request });
      return response;
    },
  };
  const blocked = () => log({ event: 'blocked', reason: 'identity_leak' });
  return wrapLanguageModel({ model: baseModel(settings, fetch), middleware: [maskingMiddleware(identity, blocked), transport] });
}

/**
 * An endpoint error may echo the request or the provider's records, so only its message passes, and only if it holds
 * no identity. The original error is dropped, not kept as a cause: its response body could carry any value.
 */
const sent = (doGenerate: () => PromiseLike<GenerateResult>, identity: Identity): Promise<GenerateResult> =>
  Promise.resolve(doGenerate()).catch((error: unknown) => {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(leaks(message, identity) ? 'The model endpoint failed; its error held an identity value and was withheld.' : message);
  });

const count = (tokens: unknown) => (typeof tokens === 'number' ? tokens : undefined);

/**
 * Only what the SDK needs back, and the token counts as numbers: a provider's extra usage fields or response metadata
 * could carry anything, so they are never saved, logged or returned.
 */
function replyOf({ content, finishReason, usage, warnings }: GenerateResult): GenerateResult {
  const { inputTokens: input, outputTokens: output } = usage;
  return {
    content,
    finishReason,
    usage: {
      inputTokens: { total: count(input.total), noCache: count(input.noCache), cacheRead: count(input.cacheRead), cacheWrite: count(input.cacheWrite) },
      outputTokens: { total: count(output.total), text: count(output.text), reasoning: count(output.reasoning) },
    },
    warnings,
  };
}

/** In replay nothing may reach a network, so the adapter is never built and the base model refuses every call. */
function baseModel(settings: Settings, fetch: typeof globalThis.fetch | undefined): BaseModel {
  if (settings.mode !== 'replay') {
    return createOpenAICompatible({ name: 'endpoint', baseURL: settings.baseURL, apiKey: settings.apiKey, fetch })(settings.model);
  }
  const refuse = () => {
    throw new Error('Replay never calls a model');
  };
  return { specificationVersion: 'v4', provider: 'replay', modelId: settings.model, supportedUrls: {}, doGenerate: refuse, doStream: refuse };
}
