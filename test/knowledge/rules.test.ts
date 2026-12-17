import { expect, test } from 'vitest';
import { assess } from '../../src/decide/assess.ts';
import { ALIASES, PRODUCTS } from '../../src/knowledge/products.ts';
import { RULES, type RuleId } from '../../src/knowledge/rules.ts';
import type { Entry, LineId, Rule } from '../../src/types.ts';
import { RULE_EXAMPLES, type BoundaryPair } from './rule-examples.ts';

const DAY_MS = 86_400_000;

test('each rule has the status and scope SPEC.md gives it', () => {
  expect(Object.values(RULES).map(({ key, status, appliesTo }) => `${key.id} ${status} ${appliesTo}`)).toEqual([
    'R1 approved plan',
    'R2 approved both',
    'R3 approved plan',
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

// Spec 003 decision 4: no dose is judged before every rule that can change its verdict is wired; varicella's come later.
test('no varicella dose is judged yet', () => {
  const varicella = (line: LineId, date: string): Entry => ({
    line,
    product: PRODUCTS.VARIVAX.key,
    alias: ALIASES['alias:Varivax'].key,
    antigens: ['varicella'],
    readings: [date],
  });
  expect(assess([varicella('S1-L1', '2025-02-11'), varicella('S1-L2', '2025-03-13')], { dob: '2023-06-15', visit: '2025-03-13' }, [])).toMatchObject({
    kind: 'assessed',
    verdicts: [],
  });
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

// Each MMR rule's boundary pair through the engine, judging the last dose. An approved pair states its rule judged alone,
// so where a proposed rule splits it (R2's 27 days under P2), the alternative with that rule out of force carries it.
// A proposed pair's ifInForce side that differs is needs_review naming the rule (ADR 0006).
test.each(['R2', 'R7', 'P2', 'P3', 'P5'] as const)("%s's boundary pair gives its expected verdict through the engine", (id) => {
  for (const example of RULE_EXAMPLES[id].cases) {
    const entries = example.doses.map((dose, index): Entry => ({
      line: `S1-L${index + 1}` as LineId,
      product: PRODUCTS.Priorix.key,
      alias: ALIASES['alias:Priorix'].key,
      antigens: PRODUCTS.Priorix.antigens,
      readings: [dose.date],
    }));
    const travel = example.doses.flatMap((dose, index) => ('givenForTravel' in dose ? [`S1-L${index + 1}` as LineId] : []));
    const assessment = assess(entries, { dob: example.dob, visit: example.doses.at(-1)!.date }, travel);
    const verdict = assessment.kind === 'assessed' ? assessment.verdicts.find((candidate) => candidate.line === entries.at(-1)!.line) : undefined;
    if (!verdict) throw new Error(`${id}: no verdict for the last dose`);
    const expected = 'status' in example ? example.status : example.ifInForce;
    if (verdict.status !== 'needs_review') {
      expect(verdict.status).toBe(expected);
      continue;
    }
    const decisive =
      'status' in example
        ? verdict.alternatives.filter((alternative) => alternative.reading === 'out of force')
        : verdict.alternatives.filter((alternative) => alternative.dimension === `rule:${id}` && alternative.reading === 'in force');
    expect(decisive.length).toBeGreaterThan(0);
    for (const alternative of decisive) expect(alternative.outcomes).toContain(expected);
  }
});
