// @vitest-environment happy-dom
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { settingsFrom } from '../src/agent/model.ts';
import { answerFrom } from '../src/decide/inputs.ts';
import { casePayload } from '../src/server/api.ts';
import type { CasePayload } from '../src/types.ts';
import { Screen } from './screen.tsx';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

async function payloadOf(caseId: string, answers: readonly string[] = []): Promise<CasePayload> {
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  return casePayload(`data/cases/${caseId}`, answers.map(answerFrom), { settings: settingsFrom({}), runs });
}

/** The row of a table whose header cell reads `name`, and its expandable trace whose summary starts with `label`. */
function traceOf(container: HTMLElement, table: string, name: string, label: string) {
  const row = within(within(container).getByRole('table', { name: table }))
    .getAllByRole('row')
    .find((candidate) => candidate.querySelector('th')?.textContent === name)!;
  const details = [...row.querySelectorAll('details')].find((element) => element.querySelector('summary')!.textContent!.startsWith(label))!;
  return { details, summary: details.querySelector('summary')! };
}

const open = (summary: HTMLElement) => fireEvent.click(summary);
const chips = (details: HTMLElement, group: string) =>
  [...details.querySelectorAll('h4')].find((heading) => heading.textContent === group)!.nextElementSibling!.querySelectorAll(':scope > li');
const markedLines = (container: HTMLElement) =>
  [...within(container).getByRole('region', { name: 'Evidence' }).querySelectorAll('[aria-current="true"]')].map((line) => line.id);

// Spec 006 checks 6 and 7, on hard-01: the S1-L4 measles row opens to its trace, each reading described by its R2 v1
// alternative, and opening it marks both lines the verdict used.
test('hard-01: opening the S1-L4 measles row shows its trace and marks S1-L3 and S1-L4', async () => {
  const scrolled = vi.spyOn(Element.prototype, 'scrollIntoView');
  const { container } = render(<Screen caseId="hard-01" payload={await payloadOf('hard-01')} />);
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
    'alias:Priorix v1 → Priorix v1 → measles, mumps, rubella',
  ]);
  expect([...chips(details, 'From the rules')].map((chip) => chip.textContent)).toEqual(['R2 v1 approved']);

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
  const { container } = render(<Screen caseId="routine-01" payload={await payloadOf('routine-01')} />);
  const { details, summary } = traceOf(container, 'Catch-up plan', 'varicella', '→ Due');
  open(summary);
  expect(markedLines(container)).toEqual(['S1-L4']);
  expect([...chips(details, 'From the record')].map((chip) => chip.textContent)).toEqual(['S1-L4', "Child's date of birth", 'Visit date']);
  expect([...chips(details, 'From the rules')].map((chip) => chip.textContent)).toEqual(['R3 v2 approved', 'R5 v2 approved']);
});

test('hard-01 answered 3 April: the S1-L4 row names the answer that pinned its date', async () => {
  const { container } = render(<Screen caseId="hard-01" payload={await payloadOf('hard-01', ['S1-L4=2025-04-03'])} />);
  const { details } = traceOf(container, 'Doses on the record', 'S1-L4', 'measles');
  expect([...chips(details, 'From the rules')].map((chip) => chip.textContent)).toEqual(['R2 v1 approved', 'Answer: S1-L4 is 3 Apr 2025']);
});

// No demo case relies on an approval, so this one names the alias approval its product was read with.
test('an approval chip shows the role, the date and that the approval is simulated', async () => {
  const payload = await payloadOf('hard-01');
  const verdict = (payload.assessment as Extract<CasePayload['assessment'], { kind: 'assessed' }>).verdicts[0]!;
  const approved = {
    ...payload,
    assessment: { ...payload.assessment, verdicts: [{ ...verdict, because: { ...verdict.because, approvals: [verdict.because.alias] } }] },
  };
  const { container } = render(<Screen caseId="hard-01" payload={approved as CasePayload} />);
  const { details } = traceOf(container, 'Doses on the record', 'S1-L3', 'measles');
  expect([...chips(details, 'From the rules')].map((chip) => chip.textContent)).toEqual([
    'R2 v1 approved',
    'alias:Priorix v1: medical lead, 17 Dec 2026. Simulated approval',
  ]);
});
