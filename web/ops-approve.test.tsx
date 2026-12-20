// @vitest-environment happy-dom
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanup, fireEvent, render, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
import { opsApi } from '../src/server/ops.ts';
import type { OpsPayload } from '../src/types.ts';
import { expectEveryFactAtItsPath } from '../test/ops-paths.ts';
import { serve } from '../test/server/serve.ts';
import { runOps } from './api.ts';
import { Ops } from './ops.tsx';

afterEach(cleanup);

// The view approves through the real operations API on loopback, read by code with no model, on a fixed clock.
let close = async () => {};
let initial: OpsPayload;
beforeAll(async () => {
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  const server = await serve(opsApi({ cases: 'data/generated', runs, clock: () => new Date('2026-12-18T02:00:00Z') }));
  close = server.close;
  (window as unknown as { happyDOM: { setURL: (url: string) => void } }).happyDOM.setURL(`${server.base}/?view=ops`);
  initial = await runOps([]);
}, 60_000);
afterAll(() => close());

const ANNOUNCED = 'Approval recorded, simulated. It is listed under Approvals with the cases it changed.';
const RECORD_NOTE = 'Simulated approval. Kept on this page only: a reload clears it. No rule or product file changes.';

function formOf(container: HTMLElement) {
  const waiting = within(container).getByRole('region', { name: 'Waiting for approval' });
  const mapping = within(waiting).getByText('alias:MMR-II').closest('li')!;
  const form = mapping.querySelector('form')!;
  return {
    mapping,
    form,
    role: within(form).getByRole('combobox', { name: 'Approver role' }) as HTMLSelectElement,
    basis: within(form).getByRole('textbox', { name: 'Basis' }) as HTMLTextAreaElement,
    approve: within(form).getByRole('button', { name: 'Approve' }) as HTMLButtonElement,
  };
}
const helpOf = (button: HTMLButtonElement) => document.getElementById(button.getAttribute('aria-describedby') ?? '')?.textContent;

// Spec 009 check 8: a native form for the mapping, its button disabled with a message until a role and a basis are given.
test('the mapping has a native form, and Approve waits for both a role and a basis, saying so', () => {
  const { container } = render(<Ops initial={initial} />);
  const { mapping, role, basis, approve } = formOf(container);
  expect(mapping.textContent).toContain('Proposed, not yet approved');
  expect([...role.options].map((option) => option.value)).toEqual(['', 'medical lead']);
  expect(approve.disabled).toBe(true);
  expect(helpOf(approve)).toBe('Give a basis and the approver role to approve.');
  fireEvent.change(role, { target: { value: 'medical lead' } });
  expect(approve.disabled).toBe(true);
  fireEvent.change(basis, { target: { value: '   ' } });
  expect(approve.disabled).toBe(true);
  fireEvent.change(basis, { target: { value: 'Same product as M-M-R II; synthetic sign-off' } });
  expect(approve.disabled).toBe(false);
  expect(approve.hasAttribute('aria-describedby')).toBe(false);
  fireEvent.change(role, { target: { value: '' } });
  expect(approve.disabled).toBe(true);
});

test('approving reruns the cases, shows the record the server dated, and lists each case before and after', async () => {
  const { container, findByText } = render(<Ops initial={initial} />);
  const { role, basis, form } = formOf(container);
  fireEvent.change(role, { target: { value: 'medical lead' } });
  fireEvent.change(basis, { target: { value: 'Same product as M-M-R II; synthetic sign-off' } });
  // The server runs in this process, so every poll of the page while it reruns takes its CPU, and rerunning it again for
  // the expected payload doubles the work. Wait for the one reply, keep the payload the view was given, then look.
  const real = globalThis.fetch;
  let shown!: (payload: OpsPayload) => void;
  const reply = new Promise<OpsPayload>((resolve) => (shown = resolve));
  const fetched = vi.spyOn(globalThis, 'fetch').mockImplementation(async (...args) => {
    const body = await (await real(...args)).text();
    shown(JSON.parse(body) as OpsPayload);
    return new Response(body, { headers: { 'content-type': 'application/json' } });
  });
  fireEvent.submit(form);
  const served = await reply;
  fetched.mockRestore();
  const note = await findByText(RECORD_NOTE, {}, { timeout: 20_000 });
  const record = note.closest('li')!;
  expect(record.querySelector('[data-path="approvals.0.role"]')!.textContent).toBe('medical lead');
  expect(record.querySelector('[data-path="approvals.0.date"]')!.textContent).toBe('18 Dec 2026');
  expect(record.querySelector('[data-path="approvals.0.basis"]')!.textContent).toBe('Same product as M-M-R II; synthetic sign-off');
  // Spec 009 check 8, keyboard: the form leaves with the approved mapping, so focus moves to the record and the result is announced.
  expect(document.activeElement).toBe(within(container).getByRole('heading', { name: 'Approvals' }));
  expect(within(container).getByRole('status').textContent).toBe(ANNOUNCED);
  const changes = within(container).getByRole('table', { name: 'Cases the approval changed' });
  const rows = within(changes).getAllByRole('row').slice(1);
  expect(rows).toHaveLength(30);
  for (const row of rows) expect([...row.querySelectorAll('td')].slice(2).map((cell) => cell.textContent)).toEqual(['? Needs review', '✓ Settled']);
  expect(within(container).queryByText('alias:MMR-II', { selector: '[data-path^="awaiting"]' })).toBeNull();
  expectEveryFactAtItsPath(container, served);
}, 40_000);

test('a refused approval changes nothing and says so', async () => {
  const { container, findByText } = render(<Ops initial={initial} />);
  const { role, basis, form } = formOf(container);
  fireEvent.change(role, { target: { value: 'medical lead' } });
  // A basis holding a case's identity value is refused by the server (spec 009 check 4).
  fireEvent.change(basis, { target: { value: 'Checked with Quayut Quathu' } });
  fireEvent.submit(form);
  expect(
    await findByText(
      'Nothing changed. The approval was refused: check that the role is medical lead, and that the basis is filled in and names no patient.',
      {},
      { timeout: 20_000 },
    ),
  ).toBeTruthy();
  expect(within(container).queryByText(RECORD_NOTE)).toBeNull();
  expect(within(container).getByRole('status').textContent).toBe('');
  expect(container.querySelector('[data-path="totals.settled.count"]')!.textContent).toBe('125');
}, 40_000);

// Spec 013 check 9: the field names its limit, and the browser stops typing at it; long unbroken text wraps in the CSS.
test('the basis field says "500 characters" and takes no more', () => {
  const { container } = render(<Ops initial={initial} />);
  const { form, basis } = formOf(container);
  expect(basis.maxLength).toBe(500);
  expect(form.textContent).toContain('500 characters');
});

// Spec 013 check 10: what the server said decides the words, and none of them sends anyone to a run log.
test.each([
  ['it cannot be reached', () => Promise.reject(new TypeError('Failed to fetch')), 'Nothing changed. The server could not be reached; try again.'],
  [
    'it refuses a basis over the limit',
    () => Promise.resolve(Response.json({ error: 'basis_too_long' }, { status: 400 })),
    'Nothing changed. The basis is over 500 characters.',
  ],
  [
    'it says the request was too large',
    () => Promise.resolve(Response.json({ error: 'too_large' }, { status: 413 })),
    'Nothing changed. The request was too large.',
  ],
  ['it fails', () => Promise.resolve(Response.json({ error: 'ops_failed' }, { status: 500 })), 'Nothing changed. The server could not record it; try again.'],
])('when %s, an approval says nothing changed and why', async (_, reply, message) => {
  const { container, findByRole } = render(<Ops initial={initial} />);
  const { role, basis, form } = formOf(container);
  fireEvent.change(role, { target: { value: 'medical lead' } });
  fireEvent.change(basis, { target: { value: 'Same product as M-M-R II; synthetic sign-off' } });
  const fetched = vi.spyOn(globalThis, 'fetch').mockImplementation(reply);
  try {
    fireEvent.submit(form);
    const alert = await findByRole('alert');
    expect(alert.textContent).toBe(message);
    expect(container.textContent).not.toContain('run log');
  } finally {
    fetched.mockRestore();
  }
});

// QA item O-1: while the server reruns the cases, the button says so and takes no second press.
test('while the approval runs, the button reads "Approving…" and is disabled', async () => {
  const { container, findByRole } = render(<Ops initial={initial} />);
  const { role, basis, form } = formOf(container);
  fireEvent.change(role, { target: { value: 'medical lead' } });
  fireEvent.change(basis, { target: { value: 'Same product as M-M-R II; synthetic sign-off' } });
  let answer!: (reply: Response) => void;
  const fetched = vi.spyOn(globalThis, 'fetch').mockImplementation(() => new Promise<Response>((resolve) => (answer = resolve)));
  try {
    fireEvent.submit(form);
    const running = (await within(form).findByRole('button', { name: 'Approving…' })) as HTMLButtonElement;
    expect(running.disabled).toBe(true);
    answer(Response.json({ error: 'ops_failed' }, { status: 500 }));
    await findByRole('alert');
    expect((within(form).getByRole('button', { name: 'Approve' }) as HTMLButtonElement).disabled).toBe(false);
  } finally {
    fetched.mockRestore();
  }
});
