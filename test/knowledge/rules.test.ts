import { expect, test } from 'vitest';
import { assess } from '../../src/decide/assess.ts';
import { ALIASES, PRODUCTS } from '../../src/knowledge/products.ts';
import { RULES, type RuleId } from '../../src/knowledge/rules.ts';
import type { DimensionId, LineId, Outcome, ReadEntry, Rule } from '../../src/types.ts';
import { RULE_EXAMPLES, type BoundaryPair } from './rule-examples.ts';
import { CURRENT } from './current.ts';

const DAY_MS = 86_400_000;

test('each rule has the status and scope SPEC.md gives it', () => {
  expect(Object.values(RULES).map(({ key, status, appliesTo }) => `${key.id} ${status} ${appliesTo}`)).toEqual([
    'R1 approved plan',
    'R2 approved both',
    'R3 approved both',
    'R4 approved both',
    'R5 approved plan',
    'R6 approved plan',
    'R7 approved past dose',
    'P1 proposed both',
    'P2 proposed past dose',
    'P3 proposed past dose',
    'P4 proposed past dose',
    'P5 proposed past dose',
  ]);
});

const refsOf = (rule: Rule) => (rule.status === 'approved' ? rule.sources.map((source) => source.ref) : rule.precedents);

// R2 and R7 cite MMR (Q5, Q11); R3, R4 and P4 cite varicella (Q6, Q7); P3 covers a first MMR or varicella dose.
test('each rule that judges antigens names the ones its source covers', () => {
  const { R2, R3, R4, R7, P3, P4 } = RULES;
  expect(Object.fromEntries([R2, R3, R4, R7, P3, P4].map((rule) => [rule.key.id, rule.antigens]))).toEqual({
    R2: ['measles', 'mumps', 'rubella'],
    R3: ['varicella'],
    R4: ['varicella'],
    R7: ['measles', 'mumps', 'rubella'],
    P3: ['measles', 'mumps', 'rubella', 'varicella'],
    P4: ['varicella'],
  });
});

// P3 covers a first MMR or varicella dose, so it needs a precedent for each: the Green Book (MMR) and the Pink Book (varicella).
test('P3 names a precedent for each vaccine it covers', () => {
  expect(RULES.P3.precedents).toEqual(['F3', 'F5']);
});

type Case = BoundaryPair['cases'][number];
const inputDates = (example: Case) => [example.dob, ...example.doses.map((dose) => dose.date), ...('visit' in example ? [example.visit] : [])];

function outcomesOf(pair: BoundaryPair): readonly unknown[] {
  switch (pair.kind) {
    case 'past dose':
      return pair.cases.map((example) => ('status' in example ? example.status : example.ifInForce));
    case 'due date':
      return pair.cases.map((example) => example.earliestDue);
    case 'product choice':
      return pair.cases.map((example) => example.mmrvAllowed);
    case 'consent flag':
      return pair.cases.map((example) => example.consentFlag);
  }
}

test.each(Object.entries(RULE_EXAMPLES) as [RuleId, BoundaryPair][])(
  '%s: its boundary pair is one day apart, away from month-ends, cites the rule and changes the outcome',
  (id, pair) => {
    const [below, at] = pair.cases;
    const [belowDates, atDates] = [inputDates(below), inputDates(at)];
    const differences = belowDates.flatMap((date, index) => (date === atDates[index] ? [] : [(Date.parse(atDates[index]!) - Date.parse(date)) / DAY_MS]));

    expect(differences).toEqual([1]);
    expect([...belowDates, ...atDates].filter((date) => Number(date.slice(8)) > 28)).toEqual([]);
    expect(refsOf(RULES[id])).toContain(pair.cites);
    const [belowOutcome, atOutcome] = outcomesOf(pair);
    expect(belowOutcome).not.toEqual(atOutcome);
  },
);

// Each past-dose rule's boundary pair through the engine: the exact verdict on every antigen of the last dose.
type Alternatives = readonly (readonly [DimensionId, string, readonly Outcome[]])[];
type Through =
  | { readonly status: Outcome }
  | { readonly splitBy: readonly DimensionId[]; readonly alternatives: Alternatives; readonly carries?: readonly [DimensionId, string] };
const split = (splitBy: readonly DimensionId[], alternatives: Alternatives, carries?: readonly [DimensionId, string]): Through => ({
  splitBy,
  alternatives,
  carries,
});
const P2_SPLIT: Alternatives = [
  ['rule:P2', 'in force', ['counts']],
  ['rule:P2', 'out of force', ['does_not_count']],
];
const THROUGH_ENGINE: Record<'R2' | 'R4' | 'R7' | 'P1' | 'P2' | 'P3' | 'P4' | 'P5', readonly [Through, Through]> = {
  // An approved pair states its rule judged alone: R2's 27 days falls in P2's grace, so R2's outcome is P2 out of force.
  R2: [split(['rule:P2'], P2_SPLIT, ['rule:P2', 'out of force']), { status: 'counts' }],
  // R4's 27 days at 13-17 also falls in P2's grace, which P2 v2 extends to R4.
  R4: [split(['rule:P2'], P2_SPLIT, ['rule:P2', 'out of force']), { status: 'counts' }],
  R7: [{ status: 'does_not_count' }, { status: 'counts' }],
  P1: [
    split(
      ['rule:P1'],
      [
        ['rule:P1', 'in force', ['does_not_count']],
        ['rule:P1', 'out of force', ['counts']],
      ],
      ['rule:P1', 'in force'],
    ),
    { status: 'counts' },
  ],
  // A proposed pair's in-force outcome is needs_review naming the rule, never settled by it alone (ADR 0006).
  P2: [{ status: 'does_not_count' }, split(['rule:P2'], P2_SPLIT, ['rule:P2', 'in force'])],
  P3: [
    split(
      ['rule:P3'],
      [
        ['rule:P3', 'in force', ['does_not_count']],
        ['rule:P3', 'out of force', ['counts']],
      ],
      ['rule:P3', 'in force'],
    ),
    { status: 'counts' },
  ],
  // Under 13 and under 3 months no approved rule judges a dose 2, so with P4 out of force its outcome is undecided.
  P4: [
    split(
      ['rule:P4'],
      [
        ['rule:P4', 'in force', ['does_not_count']],
        ['rule:P4', 'out of force', ['undecided']],
      ],
      ['rule:P4', 'in force'],
    ),
    split(
      ['rule:P4'],
      [
        ['rule:P4', 'in force', ['counts']],
        ['rule:P4', 'out of force', ['undecided']],
      ],
      ['rule:P4', 'in force'],
    ),
  ],
  // P5's pair stays one day apart, as every pair does, so its lower case is 27 days after the invalid dose, inside P2's
  // grace: P5 in force gives both outcomes, depending on P2, and its pair's outcome is the world with P2 out of force.
  P5: [
    split(
      ['rule:P2', 'rule:P5'],
      [
        ['rule:P2', 'in force', ['counts']],
        ['rule:P2', 'out of force', ['counts', 'does_not_count']],
        ['rule:P5', 'in force', ['counts', 'does_not_count']],
        ['rule:P5', 'out of force', ['counts']],
      ],
    ),
    { status: 'counts' },
  ],
};

const PRIORIX = { product: PRODUCTS.Priorix.key, alias: ALIASES['alias:Priorix'].key, antigens: PRODUCTS.Priorix.antigens };
const VARIVAX = { product: PRODUCTS.VARIVAX.key, alias: ALIASES['alias:Varivax'].key, antigens: PRODUCTS.VARIVAX.antigens };

const entriesOf = (example: Case) =>
  example.doses.map((dose, index): ReadEntry => ({
    line: `S1-L${index + 1}` as LineId,
    ...(dose.vaccine === 'VAR' ? VARIVAX : PRIORIX),
    readings: [dose.date],
  }));

test.each(Object.keys(THROUGH_ENGINE) as (keyof typeof THROUGH_ENGINE)[])("%s's boundary pair gives its exact verdict through the engine", (id) => {
  RULE_EXAMPLES[id].cases.forEach((example, index) => {
    const expected = THROUGH_ENGINE[id][index]!;
    const entries = entriesOf(example);
    const travel = example.doses.flatMap((dose, index) => ('givenForTravel' in dose ? [`S1-L${index + 1}` as LineId] : []));
    const assessment = assess(entries, { dob: example.dob, visit: example.doses.at(-1)!.date }, travel, [], CURRENT);
    const last = assessment.kind === 'assessed' ? assessment.verdicts.filter((verdict) => verdict.line === entries.at(-1)!.line) : [];
    const projected = last.map((verdict): Through =>
      verdict.status === 'needs_review'
        ? split(
            verdict.splitBy,
            verdict.alternatives.map(({ dimension, reading, outcomes }) => [dimension, reading, outcomes] as const),
            'carries' in expected ? expected.carries : undefined,
          )
        : { status: verdict.status },
    );
    expect(projected).toEqual(Array(entries.at(-1)!.antigens.length).fill(expected));
    // The table agrees with the pair: a settled verdict is the pair's outcome, and so is the one alternative that carries it.
    const pairOutcome = 'status' in example ? example.status : example.ifInForce;
    if ('status' in expected) expect(expected.status).toBe(pairOutcome);
    else if (expected.carries)
      expect(expected.alternatives.find(([dimension, reading]) => dimension === expected.carries![0] && reading === expected.carries![1])![2]).toEqual([
        pairOutcome,
      ]);
  });
});

// Spec 003 check 11: each plan rule's boundary pair through the engine gives its pair's outcome, planned on the visit.
test.each(['R1', 'R3', 'R5', 'R6'] as const)("%s's boundary pair gives its outcome through the plan", (id) => {
  const pair = RULE_EXAMPLES[id];
  const outcomes = pair.cases.map((example) => {
    const assessment = assess(entriesOf(example), { dob: example.dob, visit: example.visit }, [], [], CURRENT);
    if (assessment.kind !== 'assessed') throw new Error(`expected an assessment, got ${assessment.reason}`);
    const plan = assessment.plan.find((planned) => planned.antigen === (id === 'R3' ? 'varicella' : 'measles'))!;
    if (plan.status !== 'due') throw new Error(`${id}: expected a dose due, got ${plan.status}`);
    if (pair.kind === 'due date') return plan.earliest;
    if (pair.kind === 'product choice') return plan.vaccines.includes('MMRV');
    return plan.flags.some((flag) => flag.id === 'R6');
  });
  expect(outcomes).toEqual(outcomesOf(pair));
});

// Spec 018 check 2: a proposed rule's one-line proposal restates its own thresholds, so the words can't drift from the numbers.
test('each proposed rule says what it would decide, naming every threshold it carries', () => {
  for (const rule of Object.values(RULES)) {
    if (rule.status !== 'proposed') continue;
    const named = Object.entries(rule).flatMap(([field, value]) => {
      if (typeof value === 'number' && field.endsWith('Days')) return [`${value} days`];
      if (typeof value === 'number' && field.endsWith('Months')) return [`${value} months`];
      if (field === 'graceFor') return value as string[];
      return [];
    });
    expect(rule.proposes, rule.key.id).toMatch(/\S/);
    for (const threshold of named) expect(rule.proposes, rule.key.id).toContain(threshold);
  }
});
