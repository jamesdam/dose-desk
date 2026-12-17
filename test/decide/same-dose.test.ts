import { expect, test } from 'vitest';
import { bookletLines } from '../../src/data/booklet.ts';
import { writtenDates } from '../../src/data/dates.ts';
import { assess } from '../../src/decide/assess.ts';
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
  const written = new Map(lines.map((line) => [line.id, writtenDates(line.text)[0]!.written]));
  const verified = { kind: 'verified', entries: lines.map((line) => readEntry(line)!), written, leads: [], links: [] } as const;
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

// Spec 008 PR C, decision 1 amended: a link is live only in the worlds whose dates make the pair a conflict, so an answer
// can't unsettle a verdict (invariant 3). The counterexample the invariant 3 property found: the readings share 15
// January, a duplicate, and 16 January is a conflict one day later.
test('a pair that is a conflict in only some readings is held only there, and settled verdicts survive every answer', () => {
  const VARIVAX = { product: { id: 'VARIVAX', version: 1 }, alias: { id: 'alias:Varivax', version: 1 }, antigens: ['varicella'] } as const;
  const child = { dob: '2020-01-15', visit: '2034-12-31' };
  const entries = [
    { line: 'S1-L1', ...VARIVAX, readings: ['2033-01-15'], recorder: 'North Clinic' },
    { line: 'S1-L2', ...VARIVAX, readings: ['2033-01-15', '2033-01-16'] },
  ] as const;
  const status = (answer?: string) => {
    const pinned = entries.map((entry) => (answer && entry.line === 'S1-L2' ? { ...entry, readings: [answer] as const } : entry));
    const assessment = assess(pinned, child, [], [], { rules: RULES, approvals: [] });
    if (assessment.kind !== 'assessed') throw new Error(assessment.reason);
    return new Map(assessment.verdicts.map((verdict) => [verdict.line, verdict.status]));
  };
  const unanswered = status();
  for (const answer of ['2033-01-15', '2033-01-16'])
    for (const [line, verdict] of unanswered) if (verdict !== 'needs_review') expect(status(answer).get(line), `${line} answered ${answer}`).toBe(verdict);
  expect(status('2033-01-16').get('S1-L2')).toBe('needs_review');
});

test('a stamped hard-01 is held only in its 4 March world: the date question is asked, and 3 April settles it', () => {
  const STAMPED = ['MMR Priorix 11 Feb 2025', 'MMR Priorix 03/04/2025 (South Clinic)'];
  const unanswered = assessed(STAMPED);
  expect(unanswered.question).toMatchObject({ dimension: 'date:S1-L4' });
  const line4 = verdictOn(unanswered, 'S1-L4');
  expect('splitBy' in line4 && line4.splitBy).toContain('date:S1-L4');
  const april = assessed(STAMPED, { answers: [{ line: 'S1-L4', reading: '2025-04-03' }] });
  expect(verdictOn(april, 'S1-L4').status).toBe('counts');
  expect(dimensionsOf(april).filter((id) => id.startsWith('link:'))).toEqual([]);
  const march = assessed(STAMPED, { answers: [{ line: 'S1-L4', reading: '2025-03-04' }] });
  expect(verdictOn(march, 'S1-L4')).toMatchObject({ status: 'needs_review', splitBy: [LINK] });
});

// Code review of PR C, finding 1: with both links live (the 11 and 12 February readings), taking both February lines
// as the doses clears P1 for the 15 March varicella dose, and taking both March lines blocks it. Excluding one line at a
// time always leaves the other March blocker, so P1 must weigh the joint choices.
test('P1 weighs every joint choice of the live pairs, and a varicella dose they disagree on is held by both links', () => {
  const held = assessed(
    [
      'MMR Priorix 02/11/2025',
      'MMR Priorix 04 Mar 2025 (South Clinic)',
      'MMR M-M-R II 02/12/2025',
      'MMR M-M-R II 05 Mar 2025 (South Clinic)',
      'Varicella Varivax 15 Mar 2025',
    ],
    { approvals: [signedOff(RULES.P1.key)] },
  );
  const verdict = held.verdicts.find((candidate) => candidate.line === 'S1-L7')!;
  expect(verdict.status).toBe('needs_review');
  expect('splitBy' in verdict && verdict.splitBy).toEqual(expect.arrayContaining(['link:S1-L3~S1-L4', 'link:S1-L5~S1-L6']));
  expect(verdict.because.dimensions).toEqual(expect.arrayContaining(['link:S1-L3~S1-L4', 'link:S1-L5~S1-L6']));
  expect(verdict.because.rules).toContainEqual(POLICY);
});

// Re-review of PR C: the links 1–20 January and 20–15 January share 20 January, so one reading keeps 20 January and
// the other keeps 15 January. Either blocks 1 February; a choice that drops both breaks a pair and doesn't count.
test('overlapping links keep one dose of each pair, so a varicella dose blocked in every reading stays rejected by P1', () => {
  const blocked = assessed(['MMR Priorix 01 Jan 2025', 'MMR Priorix 20 Jan 2025 (South Clinic)', 'MMR Priorix 15 Jan 2025', 'Varicella Varivax 01 Feb 2025'], {
    approvals: [signedOff(RULES.P1.key)],
  });
  const verdict = blocked.verdicts.find((candidate) => candidate.line === 'S1-L6')!;
  expect(verdict).toMatchObject({ status: 'does_not_count', because: { rules: [RULES.P1.key] } });
  expect(blocked.plan.find((plan) => plan.antigen === 'varicella')!.status).toBe('due');
});

// Coordinator decision on the PR C re-review: three recorders inside 28 days link every pair, and reading all three
// links as one dose leaves no choice that keeps one dose per pair. P1 on 25 January is then a guess, so it is held.
test('when no choice keeps one dose of every linked pair, a varicella dose P1 would reject is held by the links', () => {
  const held = assessed(
    ['MMR Priorix 01 Jan 2025 (North Clinic)', 'MMR Priorix 10 Jan 2025 (South Clinic)', 'MMR Priorix 20 Jan 2025', 'Varicella Varivax 25 Jan 2025'],
    { approvals: [signedOff(RULES.P1.key)] },
  );
  const LINKS = ['link:S1-L3~S1-L4', 'link:S1-L3~S1-L5', 'link:S1-L4~S1-L5'];
  const verdict = held.verdicts.find((candidate) => candidate.line === 'S1-L6')!;
  expect(verdict.status).toBe('needs_review');
  expect(verdict.because.rules).toContainEqual(POLICY);
  expect(verdict.because.dimensions).toEqual(expect.arrayContaining(LINKS));
  const varicella = held.plan.find((plan) => plan.antigen === 'varicella')!;
  expect(varicella.status).toBe('needs_review');
  expect(varicella.because.rules).toContainEqual(POLICY);
});

// Code review of PR C, finding 2: the earlier line of a pair turns on an answer or approval about its later partner,
// which never precedes it in walk order, so the trace must name it through the link.
test("the earlier line's trace names the answer that creates or removes its link", () => {
  const STAMPED = ['MMR Priorix 11 Feb 2025', 'MMR Priorix 03/04/2025 (South Clinic)'];
  for (const reading of ['2025-03-04', '2025-04-03']) {
    const answered = assessed(STAMPED, { answers: [{ line: 'S1-L4', reading }] });
    expect(verdictOn(answered, 'S1-L3').because.answers, reading).toEqual([{ line: 'S1-L4', reading }]);
  }
});

test("the earlier line's trace names the alias approval that creates its link", () => {
  const approved = assessed(['MMR M-M-R II 11 Feb 2025', 'MMR MMR-II 26 Feb 2025 (South Clinic)'], { approvals: [MMR_II] });
  expect(verdictOn(approved, 'S1-L3').because.approvals).toEqual([ALIASES['alias:MMR-II'].key]);
});
