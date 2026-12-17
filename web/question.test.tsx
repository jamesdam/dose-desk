// @vitest-environment happy-dom
import { mkdtemp, readdir } from 'node:fs/promises';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, expect, test } from 'vitest';
import { settingsFrom } from '../src/agent/model.ts';
import { casePayload, caseApi } from '../src/server/api.ts';
import type { CasePayload } from '../src/types.ts';
import { Screen } from './screen.tsx';

afterEach(cleanup);

// The screen reruns through the real API on a loopback server, in replay: no model call, one run log per request.
let server: Server;
let runs: string;
beforeAll(async () => {
  runs = await mkdtemp(join(tmpdir(), 'runs-'));
  server = createServer(caseApi({ cases: 'data/cases', runs }));
  await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening));
  // The page's origin is the server's, as under `pnpm ui`.
  (window as unknown as { happyDOM: { setURL: (url: string) => void } }).happyDOM.setURL(
    `http://127.0.0.1:${(server.address() as AddressInfo).port}/?case=hard-01`,
  );
});
afterAll(() => new Promise((closed) => server.close(closed)));

const hard01 = async (): Promise<CasePayload> =>
  casePayload('data/cases/hard-01', { answers: [], approvals: [] }, { settings: settingsFrom({}), runs: await mkdtemp(join(tmpdir(), 'runs-')) });

const statusesOf = (container: HTMLElement, line: string) =>
  [
    ...within(within(container).getByRole('table', { name: 'Doses on the record' }))
      .getByRole('row', { name: new RegExp(line) })
      .querySelectorAll('summary'),
  ].map((summary) => summary.textContent);

// Spec 006 check 8: one fieldset with the question's text as its legend, one radio group with "I don't know" last, in a
// form whose submit button is Confirm.
test('hard-01 asks its question as one radio group in a form confirmed with Confirm', async () => {
  const payload = await hard01();
  const { container } = render(<Screen caseId="hard-01" payload={payload} />);
  const steps = within(container).getByRole('region', { name: 'Steps' });
  const group = within(steps).getByRole('group');
  expect(group.tagName).toBe('FIELDSET');
  expect(group.querySelector('legend')!.textContent).toBe(
    'Booklet line 4 reads 03/04/2025. Is it 4 March or 3 April? Is there another date on that page that shows the format?',
  );
  const radios = within(group).getAllByRole('radio');
  expect(radios.map((radio) => radio.closest('label')!.textContent!.trim())).toEqual(['4 Mar 2025', '3 Apr 2025', "I don't know"]);
  expect(new Set(radios.map((radio) => radio.getAttribute('name'))).size).toBe(1);
  const form = group.closest('form')!;
  expect(within(form).getByRole('button', { name: 'Confirm' }).getAttribute('type')).toBe('submit');
});

test.each([
  ['3 Apr 2025', ['measles ✓ Counts', 'mumps ✓ Counts', 'rubella ✓ Counts']],
  ['4 Mar 2025', ["measles ⊘ Doesn't count", "mumps ⊘ Doesn't count", "rubella ⊘ Doesn't count"]],
  ["I don't know", ['measles ? Needs review', 'mumps ? Needs review', 'rubella ? Needs review']],
] as const)('answering %s reruns through the API and shows the new assessment', async (answer, statuses) => {
  const logged = (await readdir(runs)).length;
  const screen = render(<Screen caseId="hard-01" payload={await hard01()} />);
  fireEvent.click(screen.getByRole('radio', { name: answer }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  // A date answer settles the question, so its form goes; "I don't know" keeps it and shows the answer sent.
  if (answer === "I don't know") await within(screen.getByRole('region', { name: 'Steps' })).findByText("Your answer: I don't know");
  else await waitFor(() => expect(screen.container.querySelector('fieldset')).toBeNull());
  expect(statusesOf(screen.container, 'S1-L4')).toEqual(statuses);
  expect((await readdir(runs)).length).toBe(logged + 1);
});

// PR C review: an open row's marks come from the payload on screen now, not the one it was opened under.
test('an open row marks the lines of the current payload after it changes', async () => {
  const payload = await hard01();
  const { container, rerender } = render(<Screen caseId="hard-01" payload={payload} />);
  const row = within(within(container).getByRole('table', { name: 'Doses on the record' })).getByRole('row', { name: /S1-L4/ });
  fireEvent.click(row.querySelector('summary')!);
  const marked = () => [...container.querySelectorAll('[aria-current="true"]')].map((line) => line.id);
  expect(marked()).toEqual(['S1-L3', 'S1-L4']);
  const changed = structuredClone(payload);
  (changed.assessment as unknown as { verdicts: { because: { lines: string[] } }[] }).verdicts[3]!.because.lines = ['S1-L4'];
  rerender(<Screen caseId="hard-01" payload={changed} />);
  expect(marked()).toEqual(['S1-L4']);
});
