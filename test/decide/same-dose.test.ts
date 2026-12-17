import { expect, test } from 'vitest';
import { bookletLines } from '../../src/data/booklet.ts';
import { decide } from '../../src/decide/inputs.ts';
import { possibleSameDose } from '../../src/decide/links.ts';
import { mayRecordDose, readEntry } from '../../src/decide/verify.ts';
import { ALIASES } from '../../src/knowledge/products.ts';
import { RULES } from '../../src/knowledge/rules.ts';
import type { Answer, ApprovalRecord, Assessment, LineId, Plan } from '../../src/types.ts';

// Spec 008 decision 2: a conflict pair found by code (proposed policy possible-same-dose) holds both lines; nothing merges.
const CHILD = { dob: '2024-01-01', visit: '2026-12-01' };
const signedOff = (item: ApprovalRecord['item']): ApprovalRecord => ({
  item,
  role: 'medical lead',
  basis: 'Synthetic sign-off',
  date: '2026-12-17',
  simulated: true,
});
const MMR_II = signedOff(ALIASES['alias:MMR-II'].key);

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

const POLICY = { id: 'possible-same-dose', version: 1 };
const LINK = 'link:S1-L3~S1-L4';
const PAIR = ['MMR Priorix 13 Oct 2025', 'MMR Priorix 27 Oct 2025 (South Clinic)'];
const dimensionsOf = (assessment: Assessment & { kind: 'assessed' }) => [
  ...assessment.verdicts.flatMap((verdict) => verdict.because.dimensions),
  ...assessment.plan.flatMap((plan) => plan.because.dimensions),
];

test('a two-recorder pair 14 days apart holds both lines and the MMR plan, citing possible-same-dose', () => {
  const pair = assessed(PAIR);
  for (const line of ['S1-L3', 'S1-L4'] as const) {
    const verdict = verdictOn(pair, line);
    expect(verdict.status).toBe('needs_review');
    expect('splitBy' in verdict && verdict.splitBy).toContain(LINK);
    expect(verdict.because.rules).toContainEqual(POLICY);
    expect(verdict.because.lines).toEqual(['S1-L3', 'S1-L4']);
  }
  const measles = pair.plan.find((plan) => plan.antigen === 'measles')!;
  expect(measles).toMatchObject({ status: 'needs_review', splitBy: [LINK] });
  expect(measles.because.rules).toContainEqual(POLICY);
  expect(measles.because.lines).toEqual(['S1-L3', 'S1-L4']);
  // The varicella plan keeps its dose, date and trace as with no stamp. MMRV is no longer offered: it gives a measles
  // dose, and R5 offers it only when every antigen is due, which a held MMR plan isn't.
  const unstamped = assessed([PAIR[0]!, 'MMR Priorix 27 Oct 2025']);
  const varicella = (assessment: Assessment & { kind: 'assessed' }) => assessment.plan.find((plan) => plan.antigen === 'varicella')!;
  const { vaccines, flags, ...rest } = varicella(unstamped) as Extract<Plan, { status: 'due' }>;
  expect(varicella(pair)).toMatchObject({ ...rest, vaccines: ['VAR'] });
  expect(vaccines).toEqual(['VAR', 'MMRV']);
  expect(flags.map((flag) => flag.id)).toEqual(['R6']);
  // Nothing merges: one entry per line (invariant 5).
  expect(pair.entries.map((entry) => entry.line)).toEqual(['S1-L3', 'S1-L4']);
});

test('a later dose that counts in both one-dose states counts, citing R2 only', () => {
  const later = assessed([...PAIR, 'MMR Priorix 15 Dec 2025']);
  expect(verdictOn(later, 'S1-L5')).toMatchObject({ status: 'counts', because: { rules: [{ id: 'R2', version: 1 }] } });
});

test('a later dose that counts from one line of the pair but not the other is held by the link, never by P4', () => {
  // 18 November is 36 days after 13 October and 22 after 27 October; the same clinic stamp keeps it out of a second pair.
  const later = assessed([...PAIR, 'MMR Priorix 18 Nov 2025 (South Clinic)']);
  const verdict = verdictOn(later, 'S1-L5');
  expect(verdict.status).toBe('needs_review');
  expect('splitBy' in verdict && verdict.splitBy).toContain(LINK);
  expect(verdict.because.rules).toContainEqual(POLICY);
  expect(verdict.because.rules.map((rule) => rule.id)).not.toContain('P4');
  expect(dimensionsOf(later)).not.toContain('rule:P4');
  expect(later.plan.flatMap((plan) => plan.because.lines).filter((line) => line.includes('~'))).toEqual([]);
});

// Decision 1a keeps R2 for one recorder (spec review C1).
test('a same-brand second dose 15 days later with no stamp is judged by R2, with no link', () => {
  const early = assessed(['MMR Priorix 13 Oct 2025', 'MMR Priorix 28 Oct 2025']);
  expect(verdictOn(early, 'S1-L4')).toMatchObject({ status: 'does_not_count', because: { rules: [{ id: 'R2', version: 1 }] } });
  expect(dimensionsOf(early).filter((id) => id.startsWith('link:'))).toEqual([]);
});

test('hard-01 answered 4 March keeps line 4 does_not_count under R2, with no link', () => {
  const answered = assessed(['MMR Priorix 11 Feb 2025', 'MMR Priorix 03/04/2025'], { answers: [{ line: 'S1-L4', reading: '2025-03-04' }] });
  expect(verdictOn(answered, 'S1-L4')).toMatchObject({ status: 'does_not_count', because: { rules: [{ id: 'R2', version: 1 }] } });
  expect(dimensionsOf(answered).filter((id) => id.startsWith('link:'))).toEqual([]);
});

test('a same-date duplicate keeps its verdicts and adds no dimension', () => {
  const duplicate = assessed(['MMR Priorix 13 Oct 2025', 'MMR M-M-R II 13/10/2025 (South Clinic)']);
  expect(verdictOn(duplicate, 'S1-L4')).toMatchObject({ status: 'does_not_count', because: { lines: ['S1-L3', 'S1-L4'] } });
  expect(dimensionsOf(duplicate).filter((id) => id.startsWith('link:'))).toEqual([]);
});

// Code review of PR B, finding 1: another vaccine's dose 16 days after line 4 and 30 after line 3 meets P1 only if line 4
// is a dose, which the one-dose reading leaves open.
test('with P1 approved, a varicella dose that P1 rejects only from one line of the pair is held by the link', () => {
  const held = assessed([...PAIR, 'Varicella Varivax 12 Nov 2025'], { approvals: [signedOff(RULES.P1.key)] });
  const verdict = held.verdicts.find((candidate) => candidate.line === 'S1-L5')!;
  expect(verdict.status).toBe('needs_review');
  expect('splitBy' in verdict && verdict.splitBy).toContain(LINK);
  expect(verdict.because.rules).toContainEqual(POLICY);
  const varicella = held.plan.find((plan) => plan.antigen === 'varicella')!;
  expect(varicella.status).toBe('needs_review');
  expect('splitBy' in varicella && varicella.splitBy).toContain(LINK);
});

// Code review of PR B, finding 2: both one-dose states agree that line 5 counts, but the separate reading makes it a
// third dose, so the link holds it and the trace must say so.
test('a later dose split by the link cites possible-same-dose even when both one-dose states agree', () => {
  const held = assessed(['MMR Priorix 13 Oct 2025', 'MMR Priorix 07 Nov 2025 (South Clinic)', 'MMR Priorix 20 Jan 2026 (South Clinic)'], {
    approvals: [signedOff(RULES.P2.key)],
  });
  const verdict = verdictOn(held, 'S1-L5');
  expect(verdict).toMatchObject({ status: 'needs_review', splitBy: [LINK] });
  expect(verdict.because.rules).toContainEqual(POLICY);
});
