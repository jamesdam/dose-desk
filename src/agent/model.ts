import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createOpenAICompatible } from '@ai-sdk/openai-compatible';
import { wrapLanguageModel, type LanguageModelMiddleware } from 'ai';
import type { Identity } from '../types.ts';
import { maskingMiddleware } from './mask.ts';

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

type Transport = { readonly recordings: string; readonly identity: Identity; readonly fetch?: typeof fetch };

/**
 * The SDK model for one case, in spec 005's call order: masking and the leak scan run first, in every mode; then the
 * masked request is hashed and looked up (replay), sent and saved (record) or sent (live). Always a model object: a
 * string id would resolve through the SDK's hosted gateway.
 */
export function modelFor(settings: Settings, { recordings, identity, fetch }: Transport) {
  const transport: LanguageModelMiddleware = {
    specificationVersion: 'v4',
    wrapGenerate: async ({ doGenerate, params }) => {
      const tools = params.tools?.map((tool) => ('inputSchema' in tool ? { name: tool.name, inputSchema: tool.inputSchema } : { name: tool.name }));
      const hash = createHash('sha256')
        .update(JSON.stringify({ model: settings.model, prompt: params.prompt, tools }))
        .digest('hex');
      const file = join(recordings, `${hash}.json`);
      if (settings.mode === 'replay') return replayed(file, hash);
      const { content, finishReason, usage, warnings } = await doGenerate();
      if (settings.mode === 'record') writeFileSync(file, `${JSON.stringify({ content, finishReason, usage, warnings }, null, 2)}\n`);
      return { content, finishReason, usage, warnings };
    },
  };
  return wrapLanguageModel({ model: baseModel(settings, fetch), middleware: [maskingMiddleware(identity), transport] });
}

function replayed(file: string, hash: string): GenerateResult {
  if (!existsSync(file)) throw new Error(`No recording for request ${hash}`);
  return JSON.parse(readFileSync(file, 'utf8')) as GenerateResult;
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
