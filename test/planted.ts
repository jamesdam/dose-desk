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
