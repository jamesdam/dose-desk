// @vitest-environment happy-dom
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanup, render, within } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { settingsFrom } from '../src/agent/model.ts';
import { inCase } from '../src/run.ts';
import { answerFrom } from '../src/decide/inputs.ts';
import { casePayload } from '../src/server/api.ts';
import type { Assessment, CasePayload } from '../src/types.ts';
import { Screen } from './screen.tsx';

afterEach(cleanup);

const SOURCES: CasePayload['sources'] = {
  S1: [
    { id: 'S1-L3', text: 'MMR Priorix 11 Feb 2025' },
    { id: 'S1-L4', text: 'MMR Imovax 03/04/2025' },
    { id: 'S1-L5', text: 'MMR Priorix 11/02/2025' },
  ],
  S2: [{ id: 'S2-L1', text: 'She had a shot at the airport' }],
};
const SIGNED = { role: 'medical lead', basis: 'Synthetic sign-off for the test', date: '2026-12-17', simulated: true } as const;
const KNOWLEDGE: CasePayload['knowledge'] = [
  { key: { id: 'R2', version: 1 }, status: 'approved', sources: [], approval: SIGNED },
  { key: { id: 'Priorix', version: 1 }, status: 'approved', sources: [], approval: SIGNED },
  { key: { id: 'alias:Priorix', version: 1 }, status: 'approved', sources: [], approval: SIGNED },
  { key: { id: 'alias:Imovax', version: 1 }, status: 'proposed', silence: 'Label silent: synthetic' },
  { key: { id: 'P5', version: 1 }, status: 'proposed', silence: 'NCIS silent: synthetic' },
  { key: { id: 'unsupported-product', version: 1 }, source: 'Synthetic policy' },
];
const CHILD = { dob: '2023-06-15', visit: '2025-05-20' } as const;
const payloadOf = (assessment: Assessment): CasePayload => ({
  reader: 'replay',
  sources: SOURCES,
  assessment,
  knowledge: KNOWLEDGE,
  approvals: [],
  child: CHILD,
  dueRelations: [],
});
const assessmentText = (container: HTMLElement) => within(container).getByRole('region', { name: 'Assessment' }).textContent;

// Spec 006 check 9: an escalation's reason in plain words with its lines, never the reason's code.
test.each([
  [{ kind: 'escalated', reason: 'coverage_gap', lines: ['S1-L4'] }, 'Not assessed: a booklet line that may hold a dose was not read. Lines: S1-L4.'],
  [
    { kind: 'escalated', reason: 'too_many_worlds', lines: ['S1-L3', 'S1-L4'], entries: [] },
    'Not assessed: too many readings to weigh at once. Lines: S1-L3, S1-L4.',
  ],
  // Review D-F4: the engine escalates on the child's age at the visit, whatever the doses' dates.
  [
    { kind: 'escalated', reason: 'outside_ncis_ages', lines: [], entries: [] },
    "Not assessed: the child's age at the visit is outside the schedule's range. Lines: none.",
  ],
] as const)('an escalation reads in plain words: %j', (assessment, words) => {
  const { container } = render(<Screen caseId="fixture" payload={payloadOf(assessment)} />);
  expect(assessmentText(container)).toContain(words);
  expect(assessmentText(container)).not.toContain(assessment.reason);
});

test('an escalation the reader asked for shows its commentary, labelled', () => {
  const assessment = { kind: 'escalated', reason: 'agent_escalated', lines: ['S1-L4'], commentary: 'The date on line 4 is smudged.' } as const;
  const { container } = render(<Screen caseId="fixture" payload={payloadOf(assessment)} />);
  expect(assessmentText(container)).toContain('Not assessed: the reader asked for a person. Lines: S1-L4.');
  expect(assessmentText(container)).toContain('Commentary: The date on line 4 is smudged.');
});

const LIMITED: Assessment = {
  kind: 'assessed',
  rulesEvaluated: [{ id: 'R2', version: 1 }],
  entries: [
    { line: 'S1-L3', product: { id: 'Priorix', version: 1 }, alias: { id: 'alias:Priorix', version: 1 }, antigens: ['measles'], readings: ['2025-02-11'] },
    {
      line: 'S1-L4',
      readings: ['2025-03-04', '2025-04-03'],
      status: 'unsupported',
      policy: { id: 'unsupported-product', version: 1 },
      awaitingApproval: { id: 'alias:Imovax', version: 1 },
    },
    { line: 'S1-L5', product: { id: 'Priorix', version: 1 }, alias: { id: 'alias:Priorix', version: 1 }, antigens: ['measles'], readings: ['2025-02-11'] },
  ],
  verdicts: [],
  plan: [],
  awaitingApproval: [{ id: 'P5', version: 1 }],
  leads: ['S2-L1'],
  proposedLinks: [['S1-L3', 'S1-L5']],
};

// Check 9: leads, proposed links, items awaiting approval and unsupported entries, each worded from the payload.
test('the limits of an assessment are listed, each with its line or item', () => {
  const { container } = render(<Screen caseId="fixture" payload={payloadOf(LIMITED)} />);
  const limits = within(within(container).getByRole('region', { name: 'Assessment' })).getByRole('list', { name: 'Limits of this assessment' });
  expect([...limits.querySelectorAll(':scope > li')].map((item) => item.textContent)).toEqual([
    'S1-L4: ▭ Not covered, under unsupported-product v1. alias:Imovax v1: Proposed, not yet approved',
    'S2-L1: Lead, not a dose',
    'S1-L3 and S1-L5: Possible same dose. A person confirms.',
    'P5 v1: Proposed, not yet approved',
  ]);
});

test('an assessment with no limits lists none', () => {
  const { container } = render(
    <Screen
      caseId="fixture"
      payload={payloadOf({
        ...LIMITED,
        entries: LIMITED.entries.slice(0, 1),
        awaitingApproval: undefined,
        leads: undefined,
        proposedLinks: undefined,
      } as Assessment)}
    />,
  );
  expect(within(container).queryByRole('list', { name: 'Limits of this assessment' })).toBeNull();
});

// Check 9: a proposed rule in a trace says it is not yet approved. hard-01 answered 4 March plans with P5 in force.
test('a proposed rule in a trace reads "Proposed, not yet approved"', async () => {
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  const payload = await casePayload(
    'data/cases/hard-01',
    { answers: [answerFrom('S1-L4=2025-03-04')], approvals: [] },
    { settings: settingsFrom({}), runs, recordingsOf: inCase },
  );
  const { container } = render(<Screen caseId="hard-01" payload={payload} />);
  const row = within(within(container).getByRole('table', { name: 'Catch-up plan' })).getByRole('row', { name: /^measles/ });
  expect(row.textContent).toContain('P5 v1 Proposed, not yet approved');
});
