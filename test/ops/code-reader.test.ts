import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { assessByCode } from '../../src/run.ts';
import { assessGenerated, generatedIds } from '../generated.ts';

// Spec 009 check 1. The sha256 of the 300 S5a assessments: each assessment's JSON and a newline, in case order. It was
// the test helper's at f47f433, before the code reader moved into src/; spec 014 changed it on purpose, when ISO and
// dotted dates became readable; spec 017 changed it on purpose, when the model's proposed names joined the table: the
// 30 Prioriks and Varivaks entries now name the alias they wait on, and no verdict or plan changed (diffed against
// the pre-017 tag). The code reader builds no model.
const AFTER_SPEC_017 = '331ca91a3b9081d364a1fb93123ee5cad68b2af9fb585c7e3bce53a679c2f214';

test('the code reader assesses the 300 S5a cases as recorded after spec 017', async () => {
  const hash = createHash('sha256');
  for (const id of await generatedIds())
    hash.update(`${JSON.stringify(await assessByCode(join('data/generated', id), { answers: [], travel: [], approvals: [] }))}\n`);
  expect(hash.digest('hex')).toBe(AFTER_SPEC_017);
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
