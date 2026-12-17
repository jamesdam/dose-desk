import { expect, test } from 'vitest';
import { assessCase } from './cli.ts';

// Spec 004 check 1 (demo scene 1): every brand maps, every dose counts, MMR is complete and varicella dose 2 is due, with
// no question. Asserted from the CLI's own output; data/expected/ is read only by the evaluation harness.
test('routine-01: every dose counts, MMR is complete and varicella dose 2 is due, with no question', () => {
  const run = assessCase('routine-01');
  expect(run.status).toBe(0);
  const assessment = JSON.parse(run.stdout);
  expect(assessment.kind).toBe('assessed');
  expect(assessment.question).toBeUndefined();
  expect(assessment.awaitingApproval).toBeUndefined();
  expect(assessment.verdicts.map(({ line, antigen, status }: Record<string, string>) => [line, antigen, status])).toEqual([
    ['S1-L3', 'measles', 'counts'],
    ['S1-L3', 'mumps', 'counts'],
    ['S1-L3', 'rubella', 'counts'],
    ['S1-L4', 'varicella', 'counts'],
    ['S1-L5', 'measles', 'counts'],
    ['S1-L5', 'mumps', 'counts'],
    ['S1-L5', 'rubella', 'counts'],
  ]);
  expect(assessment.plan.map(({ antigen, status }: Record<string, string>) => [antigen, status])).toEqual([
    ['measles', 'complete'],
    ['mumps', 'complete'],
    ['rubella', 'complete'],
    ['varicella', 'due'],
  ]);
  // R3: 3 months after S1-L4. MMRV is withheld because MMR is complete (QUESTIONS.md).
  expect(assessment.plan[3]).toMatchObject({ dose: 2, earliest: '2024-06-14', vaccines: ['VAR'], flags: [] });
});
