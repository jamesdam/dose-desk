// @vitest-environment happy-dom
import { cleanup, render, within } from '@testing-library/react';
import { afterEach, beforeAll, expect, test } from 'vitest';
import { opsPayload } from '../src/server/ops.ts';
import type { OpsPayload } from '../src/types.ts';
import { Ops } from './ops.tsx';
import { day, isDate, LABEL } from '../test/screen-paths.ts';

afterEach(cleanup);

let payload: OpsPayload;
beforeAll(async () => {
  payload = await opsPayload([], { cases: 'data/generated' });
}, 60_000);

const valueAt = (value: unknown, path: string): unknown =>
  path.split('.').reduce<unknown>((at, key) => (at as Record<string, unknown> | undefined)?.[key], value);

/** The test's own expectations, apart from the screen's formatter: a case status adds two labels to the case screen's. */
const OPS_LABEL: Record<string, string> = { ...LABEL, settled: '✓ Settled', escalated: '↑ Escalated' };
const expectedText = (value: unknown) => (isDate(value) ? day(value) : typeof value === 'string' ? (OPS_LABEL[value] ?? value) : String(value));

const textNodes = (root: Node): Text[] => {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const nodes: Text[] = [];
  while (walker.nextNode()) nodes.push(walker.currentNode as Text);
  return nodes;
};

/** Spec 009 check 6: every number, date and case status on screen sits in an element naming its payload path. */
function expectEveryFactAtItsPath(container: HTMLElement, shownPayload: OpsPayload) {
  const facts = textNodes(container).filter((node) => /\d|Settled|Needs review|Escalated/.test(node.textContent ?? ''));
  expect(facts.length).toBeGreaterThan(100);
  for (const node of facts) {
    const element = node.parentElement?.closest('[data-path]');
    expect(element, `"${node.textContent}" has no payload path`).not.toBeNull();
    const path = element!.getAttribute('data-path')!;
    expect(element!.textContent, path).toBe(expectedText(valueAt(shownPayload, path)));
  }
}

// Spec 009 check 6 (invariant 2): the view renders the payload and computes nothing.
test('every number, date and case status on the view is the payload value at a named path', () => {
  const { container } = render(<Ops initial={payload} />);
  expectEveryFactAtItsPath(container, payload);
});

test('changing any one count in the payload changes the screen', () => {
  for (const path of [
    'byClinic.0.settled.count',
    'totals.escalated.count',
    'held.0.count',
    'awaiting.1.count',
    'recordProblems.2.count',
    'time.total.minutes',
    'clinics',
  ]) {
    const changed = structuredClone(payload);
    const keys = path.split('.');
    const parent = valueAt(changed, keys.slice(0, -1).join('.')) ?? changed;
    (parent as Record<string, number>)[keys.at(-1)!] = 9999;
    const { container } = render(<Ops initial={changed} />);
    expect(
      [...container.querySelectorAll(`[data-path="${path}"]`)].map((element) => element.textContent),
      path,
    ).toContain('9999');
    cleanup();
  }
});

// Spec 009 check 7: what the view shows, with each assumption tagged.
test('the header names the period, the clinics and the code reader', () => {
  const { getByRole } = render(<Ops initial={payload} />);
  const header = getByRole('banner');
  expect(header.textContent).toContain('1 Nov 2026');
  expect(header.textContent).toContain('30 Nov 2026');
  expect(header.textContent).toContain('20 clinics');
  expect(header.textContent).toContain(
    'Read by code, no model. Generated cases have no recordings: every booklet line that may record a dose is taken as an entry.',
  );
});

test('cases by clinic and status, with the status rule tagged as an assumption, and each count opening its case ids', () => {
  const { getByRole } = render(<Ops initial={payload} />);
  const region = getByRole('region', { name: 'Cases by clinic' });
  const table = within(region).getByRole('table');
  expect(within(table).getAllByRole('row')).toHaveLength(1 + 20 + 1);
  expect(region.textContent).toContain('Assumption:');
  const settled = region.querySelector('[data-path="totals.settled.count"]')!.closest('details')!;
  expect(settled.querySelector('summary')!.textContent).toContain('81');
  expect(within(settled).getAllByRole('listitem')).toHaveLength(81);
});

test('why cases are held, ranked as served, and the record problems, unranked, with their caveat', () => {
  const { getByRole } = render(<Ops initial={payload} />);
  const held = getByRole('region', { name: 'Why cases are held' });
  const reasons = within(held)
    .getAllByRole('listitem')
    .filter((item) => item.parentElement?.closest('section') === held && !item.closest('details'));
  expect(reasons.map((item) => item.querySelector('summary [data-path$=".count"]')!.textContent)).toEqual(['60', '60', '30', '30', '27', '10', '9', '9']);
  expect(reasons[0]!.textContent).toContain('Date not read');
  const problems = getByRole('region', { name: 'Record problems' });
  expect(problems.textContent).toContain('A case can have several; not all hold a case.');
  expect(problems.textContent).toContain('Missing lot number');
});

test('items waiting for approval: a rule says it is proposed and has no form', () => {
  const { getByRole } = render(<Ops initial={payload} />);
  const waiting = getByRole('region', { name: 'Waiting for approval' });
  const p4 = within(waiting).getByText('P4').closest('li')!;
  expect(p4.textContent).toContain('Proposed, not yet approved');
  expect(p4.querySelector('form')).toBeNull();
  expect(within(waiting).getByText('alias:MMR-II').closest('li')!.textContent).toContain('Proposed, not yet approved');
});

test('time: each assumption and the total are tagged illustrative', () => {
  const { getByRole } = render(<Ops initial={payload} />);
  const time = getByRole('region', { name: 'Estimated nurse time' });
  expect(within(time).getAllByText('Assumption, illustrative')).toHaveLength(3);
  expect(time.textContent).toContain('Illustrative: built from the assumptions above');
  expect(time.querySelector('[data-path="time.total.minutes"]')!.textContent).toBe(String(81 * 5 + 159 * 20 + 60 * 30));
});
