// @vitest-environment happy-dom
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { settingsFrom } from '../src/agent/model.ts';
import { inCase } from '../src/run.ts';
import { answerFrom } from '../src/decide/inputs.ts';
import { casePayload } from '../src/server/api.ts';
import type { ApprovalRecord, CasePayload } from '../src/types.ts';
import { Screen } from './screen.tsx';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function payloadOf(caseId: string, answers: readonly string[] = [], approvals: readonly ApprovalRecord[] = []): Promise<CasePayload> {
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  return casePayload(`data/cases/${caseId}`, { answers: answers.map(answerFrom), approvals }, { settings: settingsFrom({}), runs, recordingsOf: inCase });
}

/** The row of a table whose header cell reads `name`, and its expandable trace whose summary starts with `label`. */
function traceOf(container: HTMLElement, table: string, name: string, label: string) {
  const row = within(within(container).getByRole('table', { name: table }))
    .getAllByRole('row')
    .find((candidate) => candidate.querySelector('th')?.textContent === name)!;
  const details = [...row.querySelectorAll('details')].find((element) => element.querySelector('summary')!.textContent!.startsWith(label))!;
  return { details, summary: details.querySelector('summary')! };
}

/** A cited item's one-line note as the payload holds it: an approved rule's basis, a proposed rule's silence. */
const noteOf = (payload: CasePayload, id: string) => {
  const item = payload.knowledge.find(({ key }) => key.id === id)!;
  return 'approval' in item ? item.approval.basis : 'silence' in item ? item.silence : item.source;
};

const open = (summary: HTMLElement) => fireEvent.click(summary);
const chips = (details: HTMLElement, group: string) =>
  [...details.querySelectorAll('h4')].find((heading) => heading.textContent === group)!.nextElementSibling!.querySelectorAll(':scope > li');
const markedLines = (container: HTMLElement) =>
  [...within(container).getByRole('region', { name: 'Evidence' }).querySelectorAll('[aria-current="true"]')].map((line) => line.id);

// Spec 006 checks 6 and 7, on hard-01: the S1-L4 measles row opens to its trace, each reading described by its R2 v1
// alternative, and opening it marks both lines the verdict used.
test('hard-01: opening the S1-L4 measles row shows its trace and marks S1-L3 and S1-L4', async () => {
  const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView');
  const payload = await payloadOf('hard-01');
  const { container } = render(<Screen caseId="hard-01" payload={payload} />);
  const { details, summary } = traceOf(container, 'Doses on the record', 'S1-L4', 'measles');
  expect(markedLines(container)).toEqual([]);

  open(summary);
  expect(details.open).toBe(true);
  expect(markedLines(container)).toEqual(['S1-L3', 'S1-L4']);
  expect(scrolled.mock.contexts[0]).toBe(document.getElementById('S1-L3'));

  expect([...chips(details, 'From the record')].map((chip) => chip.textContent)).toEqual([
    'S1-L3',
    'S1-L4',
    "4 Mar 2025: ⊘ Doesn't count, 21 days from S1-L3. Rules: R2 v1",
    '3 Apr 2025: ✓ Counts, 51 days from S1-L3. Rules: R2 v1',
    'Priorix is read as measles, mumps, rubella',
  ]);
  expect([...chips(details, 'From the rules')].map((chip) => chip.textContent)).toEqual([`R2 v1 approved: ${noteOf(payload, 'R2')}`]);

  for (const [date, description] of [
    ['4 Mar 2025', "⊘ Doesn't count, 21 days from S1-L3. Rules: R2 v1"],
    ['3 Apr 2025', '✓ Counts, 51 days from S1-L3. Rules: R2 v1'],
  ] as const) {
    const reading = within(details).getByText(date).closest('[aria-describedby]')!;
    expect(document.getElementById(reading.getAttribute('aria-describedby')!)!.textContent).toContain(description);
  }

  open(summary);
  expect(details.open).toBe(false);
  expect(markedLines(container)).toEqual([]);
});

test('hovering or focusing a line chip marks that line alone', async () => {
  const { container } = render(<Screen caseId="routine-01" payload={await payloadOf('routine-01')} />);
  const { details } = traceOf(container, 'Doses on the record', 'S1-L5', 'measles');
  const chip = within(details).getByRole('link', { name: 'S1-L5' });
  fireEvent.mouseEnter(chip);
  expect(markedLines(container)).toEqual(['S1-L5']);
  fireEvent.mouseLeave(chip);
  expect(markedLines(container)).toEqual([]);
  fireEvent.focus(chip);
  expect(markedLines(container)).toEqual(['S1-L5']);
  fireEvent.blur(chip);
  expect(markedLines(container)).toEqual([]);
});

test('a plan row opens to its rules with version and status and the child fields its ages came from', async () => {
  const payload = await payloadOf('routine-01');
  const { container } = render(<Screen caseId="routine-01" payload={payload} />);
  const { details, summary } = traceOf(container, 'Catch-up plan', 'varicella', '→ Due');
  open(summary);
  expect(markedLines(container)).toEqual(['S1-L4']);
  // Spec 013 check 15: the child's dates come with their values.
  expect([...chips(details, 'From the record')].map((chip) => chip.textContent)).toEqual([
    'S1-L4',
    "Child's date of birth: 14 Mar 2023",
    'Visit date: 20 Mar 2025',
  ]);
  expect([...chips(details, 'From the rules')].map((chip) => chip.textContent)).toEqual([
    `R3 v2 approved: ${noteOf(payload, 'R3')}`,
    `R5 v2 approved: ${noteOf(payload, 'R5')}`,
  ]);
});

test('hard-01 answered 3 April: the S1-L4 row names the answer that pinned its date', async () => {
  const payload = await payloadOf('hard-01', ['S1-L4=2025-04-03']);
  const { container } = render(<Screen caseId="hard-01" payload={payload} />);
  const { details } = traceOf(container, 'Doses on the record', 'S1-L4', 'measles');
  expect([...chips(details, 'From the rules')].map((chip) => chip.textContent)).toEqual([
    `R2 v1 approved: ${noteOf(payload, 'R2')}`,
    'Answer: S1-L4 is 3 Apr 2025',
  ]);
});

// Review C-F1: an approval chip shows the record the engine relied on, never the item's own standing sign-off.
const P5: ApprovalRecord = {
  item: { id: 'P5', version: 1 },
  role: 'medical lead',
  basis: 'Synthetic sign-off for the test',
  date: '2026-12-16',
  simulated: true,
};

test('hard-01 answered 4 March with P5 approved: each MMR plan row shows the approval record it relied on', async () => {
  const { container } = render(<Screen caseId="hard-01" payload={await payloadOf('hard-01', ['S1-L4=2025-03-04'], [P5])} />);
  for (const antigen of ['measles', 'mumps', 'rubella']) {
    const { details } = traceOf(container, 'Catch-up plan', antigen, '→ Due');
    expect([...chips(details, 'From the rules')].map((chip) => chip.textContent)).toContain('P5 v1: medical lead, 16 Dec 2026. Simulated approval');
  }
});

// Review C-F2: no demo state has a split verdict with more than one rule or a travel line, so this fixture does. Every
// reading chip names all of the row's rules, and a travel line has its own chip, in trace order.
const SIGNED = { role: 'medical lead', basis: 'Synthetic sign-off for the test', date: '2026-12-17', simulated: true } as const;
const TRAVELLED: CasePayload = {
  reader: 'replay',
  sources: {
    S1: [
      { id: 'S1-L3', text: 'MMR Priorix 11 Feb 2025' },
      { id: 'S1-L4', text: 'MMR Priorix 03/04/2025' },
      { id: 'S1-L5', text: 'Travel 2025' },
    ],
  },
  assessment: {
    kind: 'assessed',
    rulesEvaluated: [
      { id: 'R2', version: 1 },
      { id: 'R7', version: 1 },
    ],
    entries: [
      {
        line: 'S1-L4',
        product: { id: 'Priorix', version: 1 },
        alias: { id: 'alias:Priorix', version: 1 },
        antigens: ['measles'],
        readings: ['2025-03-04', '2025-04-03'],
      },
    ],
    verdicts: [
      {
        line: 'S1-L4',
        antigen: 'measles',
        because: {
          rules: [
            { id: 'R2', version: 1 },
            { id: 'R7', version: 1 },
          ],
          lines: ['S1-L3', 'S1-L4'],
          product: { id: 'Priorix', version: 1 },
          alias: { id: 'alias:Priorix', version: 1 },
          travel: ['S1-L5'],
          dimensions: ['date:S1-L4'],
        },
        status: 'needs_review',
        splitBy: ['date:S1-L4'],
        alternatives: [
          { dimension: 'date:S1-L4', reading: '2025-03-04', outcomes: ['does_not_count'], intervals: [{ from: 'S1-L3', days: 21 }] },
          { dimension: 'date:S1-L4', reading: '2025-04-03', outcomes: ['counts'], intervals: [{ from: 'S1-L3', days: 51 }] },
        ],
      },
    ],
    plan: [],
  },
  knowledge: [
    { key: { id: 'R2', version: 1 }, status: 'approved', sources: [], approval: SIGNED },
    { key: { id: 'R7', version: 1 }, status: 'approved', sources: [], approval: SIGNED },
  ],
  approvals: [],
  child: { dob: '2023-06-15', visit: '2025-05-20' },
  dueRelations: [],
};

test('a split verdict with two rules and a travel line: the travel chip, and both rules on every reading chip', () => {
  const { container } = render(<Screen caseId="fixture" payload={TRAVELLED} />);
  const { details } = traceOf(container, 'Doses on the record', 'S1-L4', 'measles');
  expect([...chips(details, 'From the record')].map((chip) => chip.textContent)).toEqual([
    'S1-L3',
    'S1-L4',
    'Travel: S1-L5',
    "4 Mar 2025: ⊘ Doesn't count, 21 days from S1-L3. Rules: R2 v1, R7 v1",
    '3 Apr 2025: ✓ Counts, 51 days from S1-L3. Rules: R2 v1, R7 v1',
    'Priorix is read as measles',
  ]);
  for (const date of ['4 Mar 2025', '3 Apr 2025']) {
    const reading = within(details).getByText(date).closest('[aria-describedby]')!;
    expect(document.getElementById(reading.getAttribute('aria-describedby')!)!.textContent).toMatch(/Rules: R2 v1, R7 v1$/);
  }
  expect([...chips(details, 'From the rules')].map((chip) => chip.textContent)).toEqual([
    `R2 v1 approved: ${noteOf(TRAVELLED, 'R2')}`,
    `R7 v1 approved: ${noteOf(TRAVELLED, 'R7')}`,
  ]);
});

// Spec 013 check 15: a proposed rule in a trace says it is proposed, with the source note it was proposed on, and the
// plan row cites it. Its status comes from the item, not from the wording.
test('a plan row traced to proposed rule P5 shows its status and the NCIS silence it was proposed on', async () => {
  const payload = await payloadOf('hard-01', ['S1-L4=2025-03-04']);
  const { container } = render(<Screen caseId="hard-01" payload={payload} />);
  const { details } = traceOf(container, 'Catch-up plan', 'measles', '→ Due');
  expect([...chips(details, 'From the rules')].map((chip) => chip.textContent)).toContain(`P5 v1 Proposed, not yet approved: ${noteOf(payload, 'P5')}`);
});
