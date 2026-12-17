import { generateText, wrapLanguageModel } from 'ai';
import { MockLanguageModelV4 } from 'ai/test';
import { describe, expect, test } from 'vitest';
import { IdentityLeak, leaks, mask, maskingMiddleware } from '../../src/agent/mask.ts';
import { FRAGMENTS, IDENTITY, placements } from '../planted.ts';

const reply = {
  content: [{ type: 'text' as const, text: '{"entries": []}' }],
  finishReason: { unified: 'stop' as const, raw: undefined },
  usage: {
    inputTokens: { total: 1, noCache: undefined, cacheRead: undefined, cacheWrite: undefined },
    outputTokens: { total: 1, text: undefined, reasoning: undefined },
  },
  warnings: [],
};
const guarded = () => {
  const model = new MockLanguageModelV4({ doGenerate: reply });
  return { model, guarded: wrapLanguageModel({ model, middleware: maskingMiddleware(IDENTITY, () => {}) }) };
};

// Spec 005 check 1, steps 1 and 2: the identity values on file go, and so does any NRIC/FIN-shaped token, whatever
// its case or separators, even with no word boundary (decision 4: no checksum).
test('steps 1 and 2 remove the identity values and every ID-shaped token', () => {
  expect(mask('Name: Leo Marchetti  ID: T0000001A', IDENTITY)).toBe('Name: [REDACTED]  ID: [REDACTED]');
  for (const shaped of ['ID:S1234567D', 'IDS1234567D', 's1234567d', 'S-1234567-D', 'S 1234567 D'])
    expect(mask(`parent ${shaped} here`, IDENTITY)).not.toMatch(/1234567/);
  expect(mask('MMR Priorix 03/04/2025', IDENTITY)).toBe('MMR Priorix 03/04/2025');
});

// Spec 005 check 1, step 3: strictly wider than step 1. It ignores case and every non-alphanumeric character, and
// finds each name token anywhere in a string, joined to other letters too.
test('step 3 finds identity values that steps 1 and 2 leave', () => {
  for (const planted of ['Marchetti, Leo', 'LEO', 'L E O MARCHETTI', 'leo.marchetti', ...FRAGMENTS]) {
    expect(mask(planted, IDENTITY)).toBe(planted);
    expect(leaks(planted, IDENTITY)).toBe(true);
  }
  expect(leaks('Name: [REDACTED]  ID: [REDACTED]\nMMR Priorix 11 Feb 2025', IDENTITY)).toBe(false);
});

// Spec 005 check 1: a planted identity value blocks the call before the model sees it, and the error carries no value.
test.each(['Marchetti, Leo', 'LEO', 'L E O MARCHETTI'])('a request holding %s is blocked with zero model calls', async (planted) => {
  const { model, guarded: blocked } = guarded();
  const error = await generateText({ model: blocked, system: 'Point at dose lines.', prompt: `S1-L1\tParent: ${planted}` }).catch((caught: unknown) => caught);
  expect(error).toBeInstanceOf(IdentityLeak);
  expect(error).toMatchObject({ reason: 'identity_leak' });
  expect(String((error as Error).message)).not.toMatch(/leo|marchetti/i);
  expect(model.doGenerateCalls).toHaveLength(0);
});

test('every outbound message is masked before the call', async () => {
  const { model, guarded: masked } = guarded();
  await generateText({ model: masked, system: 'Case of Leo Marchetti', prompt: 'S1-L1\tName: Leo Marchetti  ID: T0000001A' });
  expect(model.doGenerateCalls).toHaveLength(1);
  expect(JSON.stringify(model.doGenerateCalls[0]!.prompt)).not.toMatch(/Leo|Marchetti|T0000001A/);
});

// Review finding 1: fragments joined to an initial, dotted or split by a newline, in any outbound message kind, are
// scanned as decoded strings and block the call.
describe.each(FRAGMENTS)('the fragment %j', (planted) => {
  test.each(Object.entries(placements(planted)))('in a %s message is blocked with zero model calls', async (_kind, request) => {
    const { model, guarded: blocked } = guarded();
    await expect(generateText({ model: blocked, ...request })).rejects.toThrow(IdentityLeak);
    expect(model.doGenerateCalls).toHaveLength(0);
  });
});

// Re-review finding 1: a string that is itself JSON is scanned after decoding too, however deeply it nests.
test('step 3 decodes strings that are JSON before scanning them', () => {
  expect(leaks('{"narrative": "L\\u0065o"}', IDENTITY)).toBe(true);
  expect(leaks(JSON.stringify(JSON.stringify({ narrative: 'Marc\nhetti' })), IDENTITY)).toBe(true);
  expect(leaks('{"narrative": "MMR Priorix"}', IDENTITY)).toBe(false);
});

// Re-review 2: the joined text of a message's parts is scanned as well as each part.
test('a name split across the text parts of an outbound message is blocked with zero model calls', async () => {
  const { model, guarded: blocked } = guarded();
  const content = [
    { type: 'text' as const, text: 'S1-L1\tLe' },
    { type: 'text' as const, text: 'o Marc' },
    { type: 'text' as const, text: 'hetti' },
  ];
  await expect(generateText({ model: blocked, messages: [{ role: 'user', content }] })).rejects.toThrow(IdentityLeak);
  expect(model.doGenerateCalls).toHaveLength(0);
});
