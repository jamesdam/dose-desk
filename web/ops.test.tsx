// @vitest-environment happy-dom
import { cleanup, render, within } from '@testing-library/react';
import { afterEach, beforeAll, expect, test } from 'vitest';
import { opsPayload } from '../src/server/ops.ts';
import type { OpsPayload } from '../src/types.ts';
import { Ops } from './ops.tsx';
import { expectEveryFactAtItsPath } from '../test/ops-paths.ts';

afterEach(cleanup);

let payload: OpsPayload;
beforeAll(async () => {
  payload = await opsPayload([], { cases: 'data/generated' });
}, 60_000);

// Spec 009 check 6 (invariant 2): the view renders the payload and computes nothing.
test('every number, date and case status on the view is the payload value at a named path', () => {
  const { container } = render(<Ops initial={payload} />);
  expectEveryFactAtItsPath(container, payload);
});

/** Every number in the payload made distinct, so a count, total or term the view derived would differ from the one served. */
function distinctNumbers(served: OpsPayload): OpsPayload {
  let next = 1000;
  const renumber = (value: unknown): unknown =>
    typeof value === 'number'
      ? next++
      : Array.isArray(value)
        ? value.map(renumber)
        : typeof value === 'object' && value !== null
          ? Object.fromEntries(Object.entries(value).map(([key, inner]) => [key, renumber(inner)]))
          : value;
  return renumber({
    ...served,
    approvals: [{ item: { id: 'alias:MMR-II', version: 1 }, role: 'medical lead', basis: 'Synthetic sign-off', date: '2026-12-18', simulated: true }],
    // Statuses no approval of a mapping would give, so a status rule in the view would show.
    changes: {
      count: 1,
      cases: [
        { case: 'gen-001', clinic: 'C01', before: 'needs_review', after: 'escalated' },
        { case: 'gen-002', clinic: 'C02', before: 'settled', after: 'needs_review' },
      ],
    },
  }) as OpsPayload;
}

test('changing any count, term or status in the payload changes the screen: every one is shown as served', () => {
  const { container } = render(<Ops initial={distinctNumbers(payload)} />);
  expectEveryFactAtItsPath(container, distinctNumbers(payload));
});

// Spec 009 check 7: what the view shows, with each assumption tagged.
test('the header names the period, the clinics and the code reader', () => {
  const { getByRole } = render(<Ops initial={payload} />);
  const header = getByRole('banner');
  expect(header.textContent).toContain('1 Nov 2026');
  expect(header.textContent).toContain('30 Nov 2026');
  expect(header.textContent).toContain('20 clinics');
  expect(header.textContent).toContain(
    'Assessed by the rules alone, without the AI model: every booklet line that may record a dose is taken as an entry. The AI model reads these cases only for the evaluation.',
  );
});

test('cases by clinic and status, with the status rule tagged as an assumption, and each count opening its case ids', () => {
  const { getByRole } = render(<Ops initial={payload} />);
  const region = getByRole('region', { name: 'Cases by clinic' });
  const table = within(region).getByRole('table');
  expect(within(table).getAllByRole('row')).toHaveLength(1 + 20 + 1);
  expect(region.textContent).toContain('Assumption:');
  const settled = region.querySelector('[data-path="totals.settled.count"]')!.closest('details')!;
  expect(settled.querySelector('summary')!.textContent).toContain('125');
  expect(within(settled).getAllByRole('listitem')).toHaveLength(125);
});

test('why cases are held, ranked as served, and the record problems, unranked, with their caveat', () => {
  const { getByRole } = render(<Ops initial={payload} />);
  const held = getByRole('region', { name: 'Why cases are held' });
  const reasons = within(held)
    .getAllByRole('listitem')
    .filter((item) => item.parentElement?.closest('section') === held && !item.closest('details'));
  expect(reasons.map((item) => item.querySelector('summary [data-path$=".count"]')!.textContent)).toEqual(['60', '34', '30', '18', '14', '13', '12', '10']);
  expect(reasons[0]!.textContent).toContain('Possible same dose, for a person to confirm');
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

// QA item O-2: a proposed rule says why it has no form, so a reader does not look for one.
test('a proposed rule waiting for approval says it is for the medical lead and cannot be approved here', () => {
  const { getByRole } = render(<Ops initial={payload} />);
  const p4 = within(getByRole('region', { name: 'Waiting for approval' }))
    .getByText('P4')
    .closest('li')!;
  expect(p4.textContent).toContain("A proposed rule waits for the medical lead's review; it cannot be approved on this demo screen.");
});

test('time: each assumption and the total are tagged illustrative', () => {
  const { getByRole } = render(<Ops initial={payload} />);
  const time = getByRole('region', { name: 'Estimated nurse time' });
  expect(within(time).getAllByText('Assumption, illustrative')).toHaveLength(3);
  expect(time.textContent).toContain('Illustrative: built from the assumptions above');
  expect(time.querySelector('[data-path="time.total.minutes"]')!.textContent).toBe(String(125 * 5 + 175 * 20 + 0 * 30));
});

test('the estimated nurse time leads with the served hours, the minutes kept in the sum', () => {
  const { getByRole, container } = render(<Ops initial={payload} />);
  const card = within(getByRole('main')).getAllByText('Estimated nurse time')[0]!.closest('div')!.parentElement!;
  expect(card.textContent).toContain('about 69 hours');
  expect(card.textContent).not.toContain('minutes');
  expect(getByRole('region', { name: 'Estimated nurse time' }).textContent).toContain('= 4125 minutes, about 69 hours');
  expect(container.querySelectorAll('[data-path="time.total.hours"]')).toHaveLength(2);
});

// Spec 013 check 4: a case id on the operations view opens that case's screen.
test('every case id the view names, in a count or in a changed row, links to its case screen', () => {
  const { container } = render(<Ops initial={distinctNumbers(payload)} />);
  for (const path of ['changes.cases.0.case', 'changes.cases.1.case']) {
    const id = container.querySelector(`[data-path="${path}"]`)!;
    expect(id.closest('a')!.getAttribute('href')).toBe(`?case=${id.textContent}`);
  }
  const counted = container.querySelector('[data-path="totals.settled.cases.0"]')!;
  expect(counted.closest('a')!.getAttribute('href')).toBe(`?case=${counted.textContent}`);
});

// Spec 013 check 11: the view opens with how many cases wait for a person, and says in plain words what the labels mean.
test('the view opens with the served total of cases waiting, split by status, and starts with escalated', () => {
  const served = distinctNumbers(payload);
  const { getByRole } = render(<Ops initial={served} />);
  const first = within(getByRole('main')).getAllByRole('paragraph')[0]!;
  expect(first.textContent).toBe(
    `${served.waiting} cases wait for a person: needs review ${served.totals.needs_review.count}, escalated ${served.totals.escalated.count}. Start with escalated.`,
  );
  expect(first.querySelector('[data-path="waiting"]')!.textContent).toBe(String(served.waiting));
});

// With no case escalated, the advice points to the reason that holds the most cases: the first one served.
test('with none escalated, the view says to start with the first held reason served', () => {
  expect(payload.totals.escalated.count).toBe(0);
  const { getByRole } = render(<Ops initial={payload} />);
  const first = within(getByRole('main')).getAllByRole('paragraph')[0]!;
  expect(first.textContent).toBe(
    `${payload.waiting} cases wait for a person: needs review ${payload.totals.needs_review.count}, escalated 0. Start with: Possible same dose, for a person to confirm.`,
  );
  expect(first.textContent).not.toContain('Start with escalated');
});

test('the reasons note says they can add up to more than the cases held, and Escalated and Settled are explained', () => {
  const { getByRole } = render(<Ops initial={payload} />);
  expect(getByRole('region', { name: 'Why cases are held' }).textContent).toContain(
    'One case can have several reasons, and a possible duplicate can hold a case on its own, so the reasons can add up to more than the cases held.',
  );
  const clinics = getByRole('region', { name: 'Cases by clinic' }).textContent;
  expect(clinics).toContain('An escalated case was not assessed: a person reads the booklet.');
  expect(clinics).toContain('A settled case has no review outstanding in this assessment; the nurse still checks the record.');
});

// Spec 017 check 4: the medical lead sees that the model proposed the name, what it reads as, why, and where it was read.
test("a name the model proposed says so on its card, with the model's reason and a line it read", () => {
  const { container } = render(<Ops initial={payload} />);
  const awaiting = payload.awaiting.find((item) => item.item.id === 'alias:Prioriks')!;
  const card = [...container.querySelectorAll('#waiting ~ ul > li')].find((li) => li.textContent!.includes('alias:Prioriks'))!;
  const text = card.textContent!.replace(/\s+/g, ' ');
  expect(text).toContain('Proposed by the AI model');
  expect(text).toContain('Reads as Priorix (measles, mumps, rubella)');
  expect(text).toContain(awaiting.proposal!.reason);
  expect(text).toContain(awaiting.proposal!.evidence[0]!.text);
  expect(within(card as HTMLElement).getByRole('button', { name: 'Approve' })).toBeTruthy();
  const mmrII = [...container.querySelectorAll('#waiting ~ ul > li')].find((li) => li.textContent!.includes('alias:MMR-II'))!;
  expect(mmrII.textContent).not.toContain('Proposed by the AI model');
});

// Spec 018 check 3: a proposed rule's card says what the schedule is silent on and what the rule would decide.
test('a proposed rule card shows its silence and its proposal', () => {
  const { container } = render(<Ops initial={payload} />);
  const p4 = payload.knowledge.find(({ item }) => item.id === 'P4')!;
  const card = [...container.querySelectorAll('#waiting ~ ul > li')].find((li) => li.textContent!.includes('P4 v1'))!;
  const text = card.textContent!.replace(/\s+/g, ' ');
  expect(text).toContain(p4.note);
  expect(text).toContain(p4.proposes!);
  expect(text).toContain('F4');
});

test('the Knowledge section lists every item with its version, status and basis', () => {
  const { getByRole } = render(<Ops initial={payload} />);
  const section = getByRole('region', { name: 'Knowledge' });
  const rows = within(section).getAllByRole('row').slice(1);
  expect(rows.length).toBeGreaterThanOrEqual(payload.knowledge.length);
  for (const entry of payload.knowledge) {
    const row = rows.find((one) => within(one).queryByText(entry.item.id, { exact: true }) !== null)!;
    expect(row, entry.item.id).toBeDefined();
    const text = row.textContent!.replace(/\s+/g, ' ');
    expect(text).toContain(`v${entry.item.version}`);
    expect(text).toContain(entry.note);
  }
  const prioriks = rows.find((one) => one.textContent!.includes('alias:Prioriks'))!;
  expect(prioriks.textContent).toContain('Proposed by the AI model');
  expect(rows.find((one) => one.textContent!.includes('R3'))!.textContent).toContain('Approved');
});
