import { expect, test } from 'vitest';
import { bookletLines } from '../../src/data/booklet.ts';
import { decide } from '../../src/decide/inputs.ts';
import { possibleSameDose } from '../../src/decide/links.ts';
import { mayRecordDose, readEntry } from '../../src/decide/verify.ts';
import { ALIASES } from '../../src/knowledge/products.ts';
import type { Answer, ApprovalRecord, Assessment, LineId } from '../../src/types.ts';

// Spec 008 decision 2: a conflict pair found by code (proposed policy possible-same-dose) holds both lines; nothing merges.
const CHILD = { dob: '2024-01-01', visit: '2026-12-01' };
const MMR_II: ApprovalRecord = { item: ALIASES['alias:MMR-II'].key, role: 'medical lead', basis: 'Synthetic sign-off', date: '2026-12-17', simulated: true };

/** Assesses booklet dose lines, written from line 3, as if the model had pointed at every one of them. */
function assessed(texts: readonly string[], { answers = [], approvals = [] }: { answers?: Answer[]; approvals?: ApprovalRecord[] } = {}) {
  const lines = bookletLines(['Name: [REDACTED]', 'Immunisation record', ...texts].join('\n')).filter((line, index) => index > 0 && mayRecordDose(line.text));
  const verified = { kind: 'verified', entries: lines.map((line) => readEntry(line)!), written: new Map(), leads: [], links: [] } as const;
  const assessment = decide(verified, CHILD, { answers, travel: [], approvals });
  if (assessment.kind !== 'assessed') throw new Error(`expected an assessment, got ${assessment.reason}`);
  return assessment;
}
const verdictOn = (assessment: Assessment & { kind: 'assessed' }, line: LineId) =>
  assessment.verdicts.find((verdict) => verdict.line === line && verdict.antigen === 'measles')!;

// Code review of PR A, finding 4: a stamp on a line awaiting alias approval survives the approval.
test("an approved alias keeps its line's stamp, so a second recorder still makes a conflict", () => {
  const stamped = assessed(['MMR M-M-R II 11 Feb 2025', 'MMR MMR-II 26 Feb 2025 (South Clinic)'], { approvals: [MMR_II] });
  expect(stamped.entries[1]).toMatchObject({ line: 'S1-L4', recorder: 'South Clinic' });
  expect(possibleSameDose(stamped.entries).conflicts).toEqual([['S1-L3', 'S1-L4']]);
});

test('matching stamps across an approved alias are one recorder, so R2 judges the second dose', () => {
  const same = assessed(['MMR M-M-R II 11 Feb 2025 (South Clinic)', 'MMR MMR-II 26 Feb 2025 (South Clinic)'], { approvals: [MMR_II] });
  expect(possibleSameDose(same.entries).conflicts).toEqual([]);
  expect(verdictOn(same, 'S1-L4')).toMatchObject({ status: 'does_not_count', because: { rules: [{ id: 'R2', version: 1 }] } });
});
