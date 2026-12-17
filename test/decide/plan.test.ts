import { expect, test } from 'vitest';
import { assess } from '../../src/decide/assess.ts';
import { bookletLines } from '../../src/data/booklet.ts';
import { decide } from '../../src/decide/inputs.ts';
import { verify } from '../../src/decide/verify.ts';
import { POLICIES } from '../../src/knowledge/policies.ts';
import { ALIASES, PRODUCTS } from '../../src/knowledge/products.ts';
import { RULES } from '../../src/knowledge/rules.ts';
import type { Antigen, Child, Entry, IsoDate, LineId } from '../../src/types.ts';
import { CURRENT } from '../knowledge/current.ts';
import { APPROVALS, PROPERTY_TIMEOUT_MS } from '../invariants/histories.ts';

const approving = (id: string) => ({ ...CURRENT, approvals: APPROVALS.filter(({ item }) => item.id === id) });

const priorix = (line: LineId, date: IsoDate): Entry => ({
  line,
  product: PRODUCTS.Priorix.key,
  alias: ALIASES['alias:Priorix'].key,
  antigens: PRODUCTS.Priorix.antigens,
  readings: [date],
});
const varivax = (line: LineId, date: IsoDate): Entry => ({
  line,
  product: PRODUCTS.VARIVAX.key,
  alias: ALIASES['alias:Varivax'].key,
  antigens: PRODUCTS.VARIVAX.antigens,
  readings: [date],
});
const planOf = (entries: Entry[], child: Child, antigen: Antigen, knowledge = CURRENT, travel: LineId[] = []) => {
  const assessment = assess(entries, child, travel, [], knowledge);
  if (assessment.kind !== 'assessed') throw new Error(`expected an assessment, got ${assessment.reason}`);
  return assessment.plan.find((plan) => plan.antigen === antigen)!;
};

// Decision 5: a planned dose 2 uses R2 from dose 1, so it can fall before R1's 15 months, and is flagged with R1;
// MMRV is offered for dose 2 only from 15 months (R5 v2, Q8).
test('a dose 2 due before 15 months is flagged with R1, and MMRV is offered only from 15 months', () => {
  const dose1 = [priorix('S1-L1', '2021-01-15')];
  expect(planOf(dose1, { dob: '2020-01-15', visit: '2021-02-15' }, 'measles')).toEqual({
    antigen: 'measles',
    status: 'due',
    dose: 2,
    earliest: '2021-02-12',
    vaccines: ['MMR'],
    flags: [RULES.R1.key],
    because: { rules: [RULES.R1.key, RULES.R2.key, RULES.R5.key], lines: ['S1-L1'], child: ['dob', 'visit'], dimensions: [] },
  });
  expect(planOf(dose1, { dob: '2020-01-15', visit: '2021-04-15' }, 'measles')).toMatchObject({
    vaccines: ['MMR', 'MMRV'],
    flags: [RULES.R1.key, RULES.R6.key],
  });
});

const unsupported = (line: LineId, date: IsoDate): Entry => ({ line, readings: [date], status: 'unsupported', policy: POLICIES['unknown-product'].key });

// ADR 0006: an unsupported entry could be another dose, so a plan it could change is needs_review, split by its content.
test('an unsupported entry that could be dose 2 makes the plan needs_review, naming its line', () => {
  expect(planOf([priorix('S1-L1', '2021-01-15'), unsupported('S1-L2', '2021-03-01')], { dob: '2020-01-15', visit: '2021-06-01' }, 'measles')).toMatchObject({
    status: 'needs_review',
    splitBy: ['product:S1-L2'],
    because: { lines: ['S1-L1', 'S1-L2'] },
  });
});

// Code review of PR 6, finding 5: a series complete in every world stays complete, whatever the unsupported entry holds;
// varicella, which the entry could start, needs review under the same readings.
test('an unsupported entry reopens only the plans it could change', () => {
  const entries = [priorix('S1-L1', '2022-01-01'), priorix('S1-L2', '2022-02-01'), unsupported('S1-L3', '2022-06-01')];
  const child = { dob: '2020-01-01', visit: '2022-07-01' };
  expect((['measles', 'varicella'] as const).map((antigen) => planOf(entries, child, antigen).status)).toEqual(['complete', 'needs_review']);
});

// When the worlds disagree on the dose count, the plan is needs_review split by what decides it: here P4, under 13 and
// 2 months apart, decides whether varicella dose 2 counted.
test('worlds that disagree on the dose count make the plan needs_review, split by the dimension', () => {
  const plan = planOf([varivax('S1-L1', '2021-01-15'), varivax('S1-L2', '2021-03-15')], { dob: '2020-01-15', visit: '2021-06-01' }, 'varicella');
  expect(plan).toMatchObject({ status: 'needs_review', splitBy: ['rule:P4'] });
});

// Spec 003 check 11, with verification defect 2: a measles-only dose at 9 months, then two MMR doses. No product maps a
// measles-only vaccine, so that line is unsupported; whatever it held, the two MMR doses complete the series, so the
// plan is settled with no question.
test('a measles dose at 9 months followed by two MMR doses has a settled, complete plan and no question', () => {
  const lines = bookletLines('Measles vaccine 15 Oct 2020\nMMR Priorix 20 Jan 2021\nMMR Priorix 1 Mar 2021\n');
  const evidence = verify({ entries: lines.map((line, index) => ({ source: 'S1', line: index + 1, text: line.text })) }, lines, lines, {
    lines: [],
    masked: [],
  });
  if (evidence.kind !== 'verified') throw new Error(`expected verified entries, got ${evidence.reason}`);
  expect(evidence.entries[0]).toMatchObject({ line: 'S1-L1', status: 'unsupported' });
  const assessment = decide(evidence, { dob: '2020-01-15', visit: '2021-06-01' }, { answers: [], travel: [], approvals: [] });
  if (assessment.kind !== 'assessed') throw new Error(`expected an assessment, got ${assessment.reason}`);
  expect(assessment.plan.filter((plan) => plan.antigen !== 'varicella').map((plan) => plan.status)).toEqual(['complete', 'complete', 'complete']);
  expect(assessment.question).toBeUndefined();
});

// Code review of PR 6, finding 2: the planned day passes the walk itself, with the planned vaccine among the doses, in
// every world, whether the rule that limits it is proposed or approved.
test('a planned VAR dose waits until P1 allows it after a recent MMR dose', () => {
  for (const knowledge of [CURRENT, approving('P1')]) {
    const plan = planOf([priorix('S1-L1', '2021-01-10')], { dob: '2020-01-01', visit: '2021-01-11' }, 'varicella', knowledge);
    expect(plan).toMatchObject({ status: 'due', dose: 1, earliest: '2021-02-07', because: { lines: ['S1-L1'], dimensions: ['rule:P1'] } });
    expect(plan.because.rules).toContainEqual(RULES.P1.key);
  }
});

test('a planned dose 1 after a travel dose waits until R2 allows it from that dose under P5', () => {
  for (const knowledge of [CURRENT, approving('P5')]) {
    const plan = planOf([priorix('S1-L1', '2020-12-28')], { dob: '2020-01-01', visit: '2021-01-01' }, 'measles', knowledge, ['S1-L1']);
    expect(plan).toMatchObject({ status: 'due', dose: 1, earliest: '2021-01-25', because: { lines: ['S1-L1'], dimensions: ['rule:P5'] } });
    expect(plan.because.rules).toEqual(expect.arrayContaining([RULES.R2.key, RULES.P5.key]));
  }
});

// The planned VAR dose adds P1's dimension: past the world cap its day can't be checked, so the plan needs review.
// Enumerates worlds up to the cap, so a loaded machine can pass the default 5 s timeout without any fault.
test(
  'a plan whose day would take the worlds past the cap needs review',
  () => {
    const ambiguous = Array.from({ length: 9 }, (_, index): Entry => ({
      ...priorix(`S1-L${index + 1}`, `2021-0${index + 1}-01`),
      readings: [`2021-0${index + 1}-01`, `2021-0${index + 1}-02`],
    }));
    expect(planOf(ambiguous, { dob: '2020-01-01', visit: '2022-01-01' }, 'varicella')).toMatchObject({ status: 'needs_review', splitBy: [] });
  },
  PROPERTY_TIMEOUT_MS,
);

// Code review of PR 6, finding 3: Q9 covers separate MMR and VAR through age 17, so a dose that could first be given at
// 18 is outside the schedule: the plan needs review and offers nothing.
test('a dose that could first be given at 18 needs review, with no offer', () => {
  const plan = planOf([priorix('S1-L1', '2025-12-24')], { dob: '2008-01-01', visit: '2025-12-25' }, 'measles');
  expect(plan).toMatchObject({ status: 'needs_review', splitBy: [], because: { lines: ['S1-L1'] } });
  expect(plan.because.rules).toContainEqual(RULES.R5.key);
});

// Code review of PR 6, finding 4: approved P5 measures from the dose that didn't count, so the plan cites P5, its
// approval, the dose that counted and the baseline.
test('a plan measured from a rejected dose under approved P5 cites P5, its approval and both doses', () => {
  const doses = [priorix('S1-L1', '2022-01-01'), priorix('S1-L2', '2022-01-12')];
  expect(planOf(doses, { dob: '2020-01-01', visit: '2022-01-20' }, 'measles', approving('P5'))).toMatchObject({
    status: 'due',
    dose: 2,
    earliest: '2022-02-09',
    because: { rules: [RULES.P5.key, RULES.R2.key, RULES.R5.key, RULES.R6.key], lines: ['S1-L1', 'S1-L2'], dimensions: ['rule:P5'], approvals: [RULES.P5.key] },
  });
});

// Code review of PR 6, finding 1: MMRV gives every antigen a dose, so a row offers it only on a day every antigen's
// dose may be given (R5: dose 2 from 15 months), and every row that offers it carries R6 when it gives a dose 1 at 12–47 months.
test('MMRV is withheld from the VAR row when it would give MMR dose 2 before 15 months', () => {
  const plan = planOf([priorix('S1-L1', '2021-01-01')], { dob: '2020-01-01', visit: '2021-02-01' }, 'varicella');
  expect(plan).toMatchObject({ status: 'due', dose: 1, vaccines: ['VAR'], flags: [] });
});

test('an MMR dose 2 row offering MMRV carries R6 for the first VAR dose it gives', () => {
  const plan = planOf([priorix('S1-L1', '2021-01-01')], { dob: '2020-01-01', visit: '2021-05-01' }, 'measles');
  expect(plan).toMatchObject({ status: 'due', dose: 2, vaccines: ['MMR', 'MMRV'], flags: [RULES.R1.key, RULES.R6.key] });
});

// Re-review of PR 6, finding 1: P2's grace judges past doses only (QUESTIONS.md), so a planned dose keeps R2's full
// 28 days from the travel dose that P5 measures from, whether or not P2 is approved.
test('a planned dose keeps the full R2 interval when P2 is approved', () => {
  const both = { ...CURRENT, approvals: APPROVALS.filter(({ item }) => item.id === 'P2' || item.id === 'P5') };
  for (const knowledge of [approving('P5'), both]) {
    const plan = planOf([priorix('S1-L1', '2020-12-10')], { dob: '2020-01-01', visit: '2021-01-01' }, 'measles', knowledge, ['S1-L1']);
    expect(plan).toMatchObject({ status: 'due', dose: 1, earliest: '2021-01-07' });
  }
});

// Re-review of PR 6, finding 2: the plan cites what set each world's first acceptable day, not only what failed on the
// first day tried: here the 1 February reading of L2 holds VAR back to 1 March, after L1 stops doing so.
test("a plan cites the reading that held back a world's first acceptable day", () => {
  const doses = [priorix('S1-L1', '2022-01-15'), { ...priorix('S1-L2', '2022-01-02'), readings: ['2022-01-02', '2022-02-01'] } as Entry];
  const plan = planOf(doses, { dob: '2020-01-01', visit: '2022-02-05' }, 'varicella');
  expect(plan).toMatchObject({ status: 'due', earliest: '2022-03-01' });
  expect(plan.because.lines).toEqual(['S1-L1', 'S1-L2']);
  expect(plan.because.dimensions).toEqual(expect.arrayContaining(['date:S1-L2', 'rule:P1']));
  expect(plan.because.rules).toContainEqual(RULES.P1.key);
});

// Re-review 2 of PR 6: every day tried before the day found was ruled out by something, so the plan traces the union of
// those blockers: here L1's 1 February reading rules out the visit and L2, given at the visit, the days after it.
test('a plan cites every blocker of the days tried before it, and the answer that pinned one', () => {
  const doses = [{ ...priorix('S1-L1', '2022-01-02'), readings: ['2022-01-02', '2022-02-01'] } as Entry, priorix('S1-L2', '2022-02-05')];
  const child = { dob: '2020-01-01', visit: '2022-02-05' };
  for (const answers of [[], [{ line: 'S1-L1', reading: '2022-02-01' }]] as const) {
    const assessment = assess(doses, child, [], answers, CURRENT);
    const plan = assessment.kind === 'assessed' ? assessment.plan[3]! : undefined;
    expect(plan).toMatchObject({ antigen: 'varicella', status: 'due', earliest: '2022-03-05', because: { lines: ['S1-L1', 'S1-L2'] } });
    expect(plan!.because.dimensions).toEqual(expect.arrayContaining(['date:S1-L1', 'rule:P1']));
    expect(plan!.because.rules).toContainEqual(RULES.P1.key);
    expect(plan!.because.answers).toEqual(answers.length > 0 ? answers : undefined);
  }
});
