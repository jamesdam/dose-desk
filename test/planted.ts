import type { ModelMessage } from 'ai';
import type { Identity } from '../src/types.ts';

// Synthetic identity, as in hard-01's identity.json.
export const IDENTITY: Identity = { name: 'Leo Marchetti', id: 'T0000001A' };

/** Identity fragments steps 1 and 2 leave in place (spec 005 PR A review, finding 1). */
export const FRAGMENTS = ['LeoM', 'L.E.O.', 'Leo\nMarchetti'];

/** One request per outbound message kind, carrying the planted value in that message only. */
export function placements(planted: string): Record<string, { system?: string; messages: ModelMessage[] }> {
  return {
    system: { system: `Case notes: ${planted}`, messages: [{ role: 'user', content: 'S1-L3\tMMR Priorix 11 Feb 2025' }] },
    user: { messages: [{ role: 'user', content: `S1-L1\t${planted}` }] },
    'tool result': {
      messages: [
        { role: 'user', content: 'Read line 1.' },
        { role: 'assistant', content: [{ type: 'tool-call', toolCallId: 'c1', toolName: 'readLine', input: { line: 1 } }] },
        {
          role: 'tool',
          content: [{ type: 'tool-result', toolCallId: 'c1', toolName: 'readLine', output: { type: 'json', value: { line: { text: planted } } } }],
        },
      ],
    },
  };
}

export const COMPLETION = {
  id: 'stub-1',
  object: 'chat.completion',
  created: 0,
  // The endpoint echoes its own id, as real ones do; the reply schema must drop it.
  model: 'endpoint-model-id',
  choices: [{ index: 0, message: { role: 'assistant', content: '{"entries": []}' }, finish_reason: 'stop' }],
  usage: { prompt_tokens: 3, completion_tokens: 2, total_tokens: 5 },
};

/** A compatible endpoint that never leaves the process: it keeps every request body and answers with the reply given. */
export function endpoint(reply: unknown = COMPLETION, status = 200) {
  const bodies: string[] = [];
  const fetch = async (_url: string | URL | Request, init?: RequestInit) => {
    bodies.push(String(init?.body));
    return new Response(JSON.stringify(reply), { status, headers: { 'content-type': 'application/json' } });
  };
  return { bodies, fetch };
}

/** The endpoint's own id: sent to the endpoint, never hashed, logged or written (spec 012, decision 1a). */
export const ENDPOINT_MODEL = 'endpoint-model-id';

export const ENDPOINT_ENV = {
  DOSE_DESK_BASE_URL: 'http://endpoint.invalid/v1',
  DOSE_DESK_API_KEY: 'test-key',
  DOSE_DESK_MODEL: 'small',
  DOSE_DESK_ENDPOINT_MODEL: ENDPOINT_MODEL,
};
