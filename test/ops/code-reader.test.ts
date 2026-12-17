import { createHash } from 'node:crypto';
import { join } from 'node:path';
import { expect, test } from 'vitest';
import { assessByCode } from '../../src/run.ts';
import { assessGenerated, generatedIds } from '../generated.ts';

// Spec 009 check 1. The sha256 of the 300 S5a assessments as the test helper gave them at f47f433, before the code
// reader moved into src/: each assessment's JSON and a newline, in case order. Generated cases have no recordings, so a
// model call would stop at a replay miss.
const AT_F47F433 = '79118dd2110b54945bd65e0f8d6c3b18261616bf8ceed9fe70c189ab0098dd78';

test('the code reader assesses the 300 S5a cases exactly as the test helper did', async () => {
  const hash = createHash('sha256');
  for (const id of await generatedIds())
    hash.update(`${JSON.stringify(await assessByCode(join('data/generated', id), { answers: [], travel: [], approvals: [] }))}\n`);
  expect(hash.digest('hex')).toBe(AT_F47F433);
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
