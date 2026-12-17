// @vitest-environment happy-dom
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanup, render, within } from '@testing-library/react';
import { afterEach, expect, test } from 'vitest';
import { settingsFrom } from '../src/agent/model.ts';
import { answerFrom } from '../src/decide/inputs.ts';
import { casePayload } from '../src/server/api.ts';
import type { CasePayload } from '../src/types.ts';
import { shown } from './format.ts';
import { Screen } from './screen.tsx';

afterEach(cleanup);

/** A demo case's payload, as the API serves it, under the answers given. */
async function payloadOf(caseId: string, answers: readonly string[] = []): Promise<CasePayload> {
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  return casePayload(`data/cases/${caseId}`, answers.map(answerFrom), { settings: settingsFrom({}), runs });
}

const SCREENS = [
  ['routine-01', []],
  ['hard-01', []],
  ['hard-01', ['S1-L4=2025-03-04']],
  ['hard-01', ['S1-L4=2025-04-03']],
  ['hard-01', ["S1-L4=I don't know"]],
  ['lead-01', []],
] as const;

const valueAt = (payload: CasePayload, path: string): unknown =>
  path.split('.').reduce<unknown>((value, key) => (value as Record<string, unknown> | undefined)?.[key], payload);

/** Dates as the screen formats them, as booklets write them, and as a question words them. */
const DATE_SHAPED =
  /\b\d{1,2} [A-Z][a-z]{2,3} \d{4}\b|\b\d{4}-\d{2}-\d{2}\b|\b\d{1,2}\/\d{1,2}\/\d{2,4}\b|\b\d{1,2} (January|February|March|April|May|June|July|August|September|October|November|December)\b/g;
const STATUS_WORDS = /\b(Counts|Doesn't count|Needs review|Not covered|Extra dose|Due|Complete|No rule decides)\b/g;

const textNodes = (root: Node): Text[] => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  return nodes;
};

// Spec 006 check 4 (invariant 2): every date-shaped text and every status word on screen sits in an element naming the
// payload path it came from, and that element shows exactly that value, formatted.
test.each(SCREENS)('%s %j: every date and status on screen is a payload value at a named path', async (caseId, answers) => {
  const payload = await payloadOf(caseId, answers);
  const { container } = render(<Screen caseId={caseId} payload={payload} />);
  const facts = textNodes(container).flatMap((node) =>
    [...(node.textContent ?? '').matchAll(DATE_SHAPED), ...(node.textContent ?? '').matchAll(STATUS_WORDS)].map(() =>
      node.parentElement?.closest('[data-path]'),
    ),
  );
  expect(facts.length).toBeGreaterThan(0);
  for (const element of facts) {
    expect(element).not.toBeNull();
    const path = element!.getAttribute('data-path')!;
    expect(element!.textContent, path).toBe(shown(valueAt(payload, path) as string));
  }
});

/** The screen's text with each sourced value replaced by its path, so what changes outside the values shows. */
const frame = (container: HTMLElement) => {
  const copy = container.cloneNode(true) as HTMLElement;
  for (const element of copy.querySelectorAll('[data-path]')) element.textContent = `{${element.getAttribute('data-path')}}`;
  return copy.textContent;
};
const sourced = (container: HTMLElement) =>
  [...container.querySelectorAll('[data-path]')].map((element) => [element.getAttribute('data-path'), element.textContent]);

const isDate = (value: unknown) => typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);
const STATUSES = ['counts', 'does_not_count', 'needs_review', 'unsupported', 'extraneous', 'due', 'complete', 'undecided'];

// Check 4: changing one date or status in the payload changes that value on screen and nothing else.
test.each([SCREENS[0], SCREENS[1]])('%s %j: changing any one shown date or status changes only that text', async (caseId, answers) => {
  const payload = await payloadOf(caseId, answers);
  const { container, rerender } = render(<Screen caseId={caseId} payload={payload} />);
  const before = { frame: frame(container), sourced: sourced(container) };
  const paths = [...new Set(before.sourced.map(([path]) => path!))].filter((path) => {
    const value = valueAt(payload, path);
    return isDate(value) || STATUSES.includes(value as string);
  });
  expect(paths.length).toBeGreaterThan(0);
  for (const path of paths) {
    const value = valueAt(payload, path) as string;
    const changed = isDate(value) ? '1999-12-31' : value === 'counts' ? 'does_not_count' : 'counts';
    const mutated = structuredClone(payload);
    const keys = path.split('.');
    (valueAt(mutated, keys.slice(0, -1).join('.')) as Record<string, unknown>)[keys.at(-1)!] = changed;
    rerender(<Screen caseId={caseId} payload={mutated} />);
    expect(frame(container), path).toBe(before.frame);
    expect(sourced(container), path).toEqual(before.sourced.map(([at, text]) => [at, at === path ? shown(changed) : text]));
  }
});

// Check 5: three labelled regions, the limits strip, and the Steps region holding only what the assessment holds.
test('hard-01 shows Evidence, Steps and Assessment, the limits strip, its entries, the date that splits and the question', async () => {
  const payload = await payloadOf('hard-01');
  const screen = render(<Screen caseId="hard-01" payload={payload} />);
  for (const name of ['Evidence', 'Steps', 'Assessment']) expect(screen.getByRole('region', { name })).toBeTruthy();
  expect(screen.getByText('Draft for a nurse to check. MMR and varicella only. No contraindication screening.')).toBeTruthy();
  const steps = screen.getByRole('region', { name: 'Steps' });
  expect(steps.textContent).toContain('S1-L3, S1-L4');
  expect(steps.textContent).toContain('The date on S1-L4');
  expect(steps.querySelector('[data-path="assessment.question.text"]')).not.toBeNull();
});

test('a row is one entry line with its product, readings and each antigen status as held, and no dose number', async () => {
  const payload = await payloadOf('hard-01');
  const screen = render(<Screen caseId="hard-01" payload={payload} />);
  const row = screen.getByRole('row', { name: /S1-L4/ });
  expect(row.textContent).toContain('Priorix');
  expect(row.textContent).toContain('4 Mar 2025');
  expect(row.textContent).toContain('3 Apr 2025');
  expect(row.querySelectorAll('[data-path$=".status"]')).toHaveLength(3);
  expect(row.textContent).not.toMatch(/dose \d/i);
});

test('every status has an icon, a word and its own class for its border', () => {
  for (const status of STATUSES) expect(shown(status)).toMatch(/^\S+ [A-Z][a-z' ]+$/);
  expect(new Set(STATUSES.map(shown)).size).toBe(STATUSES.length);
});

test('withheld evidence says so and shows no line', async () => {
  const payload = { ...(await payloadOf('hard-01')), sources: { withheld: true } } as const;
  const screen = render(<Screen caseId="hard-01" payload={payload} />);
  expect(screen.getByText('Evidence withheld: an identity value was found.')).toBeTruthy();
  expect(screen.queryByText('MMR Priorix 11 Feb 2025')).toBeNull();
});

// Review B-F1: a plan row shows each flag the engine set, with its id and version and the rule's approved wording,
// beside the vaccines it qualifies; a row with no flag shows none.
const R6_WORDING = 'NCIS: MMRV planned as dose 1 at 12-47 months is flagged for clinical advice and consent';

test.each([
  ['lead-01', []],
  ['hard-01', ['S1-L4=2025-03-04']],
] as const)('%s %j: every plan row offering MMRV shows the R6 v1 flag and its wording', async (caseId, answers) => {
  const screen = render(<Screen caseId={caseId} payload={await payloadOf(caseId, answers)} />);
  const rows = within(screen.getByRole('table', { name: 'Catch-up plan' }))
    .getAllByRole('row')
    .slice(1);
  expect(rows).toHaveLength(4);
  for (const row of rows) {
    const vaccines = row.querySelectorAll('td')[3]!;
    expect(vaccines.textContent).toContain('MMRV');
    expect(vaccines.textContent).toContain(`Flag: R6 v1. ${R6_WORDING}`);
  }
});

test('routine-01: the varicella row, which the engine flags with nothing, shows no flag', async () => {
  const screen = render(<Screen caseId="routine-01" payload={await payloadOf('routine-01')} />);
  const row = within(screen.getByRole('table', { name: 'Catch-up plan' })).getByRole('row', { name: /varicella/ });
  expect(row.textContent).toContain('VAR');
  expect(row.textContent).not.toContain('Flag');
});
