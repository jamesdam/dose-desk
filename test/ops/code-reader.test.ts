import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { assessByCode } from '../../src/run.ts';
import { assessGenerated, generatedIds } from '../generated.ts';

// Spec 009 check 1. The sha256 of the 300 S5a assessments: each assessment's JSON and a newline, in case order. It was
// the test helper's at f47f433, before the code reader moved into src/; spec 014 changed it on purpose, when ISO and
// dotted dates became readable. The code reader builds no model.
const AFTER_SPEC_014 = '51abb6d0f2062d218c68f8cf75bba2fb52b82abab90587b4d630a1b55cb680d0';

test('the code reader assesses the 300 S5a cases as recorded after spec 014', async () => {
  const hash = createHash('sha256');
  for (const id of await generatedIds())
    hash.update(`${JSON.stringify(await assessByCode(join('data/generated', id), { answers: [], travel: [], approvals: [] }))}\n`);
  expect(hash.digest('hex')).toBe(AFTER_SPEC_014);
});

// Code review of spec 009 PR A1, finding 1: an identity value that survives masking escalates the case, as runCase does
// (ADR 0007), so the operations view never counts it as assessed.
test('a case whose identity survives masking escalates with identity_leak', async () => {
  expect(await assessGenerated('gen-001', (booklet) => booklet.replace('Quayut Quathu', 'QUAYUT QUATHU'))).toEqual({
    kind: 'escalated',
    reason: 'identity_leak',
    lines: [],
  });
});
