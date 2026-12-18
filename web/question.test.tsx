// @vitest-environment happy-dom
import { mkdtemp, readdir } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, expect, test } from 'vitest';
import { settingsFrom } from '../src/agent/model.ts';
import { inCase } from '../src/run.ts';
import { casePayload, caseApi } from '../src/server/api.ts';
import type { CasePayload } from '../src/types.ts';
import { expectEveryFactAtItsPath } from '../test/screen-paths.ts';
import { Screen } from './screen.tsx';

// The screen reruns through the real API on a loopback server, in replay: no model call, one run log per request. The
// server keeps each body sent and served, and a test can hold the next requests or have the server refuse them.
let server: Server;
let runs: string;
const traffic = {
  sent: [] as string[],
  served: [] as string[],
  hold: undefined as Promise<void> | undefined,
  release: () => {},
  refuse: false,
  handling: [] as Promise<void>[],
};
const holdRequests = () => (traffic.hold = new Promise((resolve) => (traffic.release = resolve)));
// Review D-F6: a request still running when its test ends finishes before the next test starts, so a slow response
// can't write its log or body into another test.
afterEach(async () => {
  cleanup();
  traffic.release();
  await Promise.allSettled(traffic.handling);
  Object.assign(traffic, { sent: [], served: [], hold: undefined, release: () => {}, refuse: false, handling: [] });
});

/** Every wait on a rerun gets the same allowance, well inside the test's own budget, so a slow response isn't a failure. */
const RERUN = { timeout: 3000 };
beforeAll(async () => {
  runs = await mkdtemp(join(tmpdir(), 'runs-'));
  const api = caseApi({ cases: 'data/cases', runs });
  server = createServer((request, response) => void traffic.handling.push(handle(request, response)));
  const handle = async (request: IncomingMessage, response: ServerResponse) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(chunk as Buffer);
    const bytes = Buffer.concat(chunks);
    traffic.sent.push(bytes.toString('utf8'));
    await traffic.hold;
    if (traffic.refuse) {
      response.writeHead(500).end();
      return;
    }
    const end = response.end.bind(response);
    response.end = ((chunk: string) => (traffic.served.push(chunk), end(chunk))) as typeof response.end;
    // Replayed as bytes, as a request arrives.
    const replayed = Object.assign(Readable.from([bytes]), { url: request.url, method: request.method, headers: request.headers });
    await api(replayed as unknown as IncomingMessage, response);
  };
  await new Promise<void>((listening) => server.listen(0, '127.0.0.1', listening));
  // The page's origin is the server's, as under `pnpm ui`.
  (window as unknown as { happyDOM: { setURL: (url: string) => void } }).happyDOM.setURL(
    `http://127.0.0.1:${(server.address() as AddressInfo).port}/?case=hard-01`,
  );
});
afterAll(() => new Promise((closed) => server.close(closed)));

const hard01 = async (): Promise<CasePayload> =>
  casePayload(
    'data/cases/hard-01',
    { answers: [], approvals: [] },
    { settings: settingsFrom({}), runs: await mkdtemp(join(tmpdir(), 'runs-')), recordingsOf: inCase },
  );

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

/** Review D-F5: what a rerun served is checked as the first screen is, every date and status at its payload path. */
const expectServedOnScreen = (container: HTMLElement) => expectEveryFactAtItsPath(container, JSON.parse(traffic.served.at(-1)!) as CasePayload);

test.each([
  ['3 Apr 2025', 'S1-L4=2025-04-03', ['measles ✓ Counts', 'mumps ✓ Counts', 'rubella ✓ Counts']],
  ['4 Mar 2025', 'S1-L4=2025-03-04', ["measles ⊘ Doesn't count", "mumps ⊘ Doesn't count", "rubella ⊘ Doesn't count"]],
  ["I don't know", "S1-L4=I don't know", ['measles ? Needs review', 'mumps ? Needs review', 'rubella ? Needs review']],
] as const)('answering %s reruns through the API and shows the new assessment', async (answer, sent, statuses) => {
  const logged = (await readdir(runs)).length;
  const screen = render(<Screen caseId="hard-01" payload={await hard01()} />);
  fireEvent.click(screen.getByRole('radio', { name: answer }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  // A date answer settles the question, so its form goes; "I don't know" keeps it and shows the answer sent.
  if (answer === "I don't know") await within(screen.getByRole('region', { name: 'Steps' })).findByText("Your answer: I don't know", undefined, RERUN);
  else await waitFor(() => expect(screen.container.querySelector('fieldset')).toBeNull(), RERUN);
  expect(statusesOf(screen.container, 'S1-L4')).toEqual(statuses);
  expect((await readdir(runs)).length).toBe(logged + 1);
  expect(traffic.sent).toEqual([JSON.stringify({ answers: [sent] })]);
  expectServedOnScreen(screen.container);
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

// Review D-F1: while a rerun is pending the question can't be answered again, a second confirmation sends nothing, and a
// failed rerun keeps the assessment last shown.
test('a pending rerun disables the question, ignores a second confirmation and lands as sent', async () => {
  holdRequests();
  const screen = render(<Screen caseId="hard-01" payload={await hard01()} />);
  fireEvent.click(screen.getByRole('radio', { name: '4 Mar 2025' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await waitFor(() => expect(traffic.sent).toHaveLength(1), RERUN);
  const fieldset = screen.container.querySelector('fieldset')!;
  expect(fieldset.disabled).toBe(true);
  expect((screen.getByRole('button', { name: 'Confirm' }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.submit(fieldset.closest('form')!);
  traffic.release();
  await waitFor(() => expect(screen.container.querySelector('fieldset')).toBeNull(), RERUN);
  expect(traffic.sent).toEqual([JSON.stringify({ answers: ['S1-L4=2025-03-04'] })]);
  expect(statusesOf(screen.container, 'S1-L4')).toEqual(["measles ⊘ Doesn't count", "mumps ⊘ Doesn't count", "rubella ⊘ Doesn't count"]);
  expectServedOnScreen(screen.container);
});

test('a failed rerun keeps the last assessment and the answer it confirmed, and lets the nurse try again', async () => {
  const screen = render(<Screen caseId="hard-01" payload={await hard01()} />);
  fireEvent.click(screen.getByRole('radio', { name: "I don't know" }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await screen.findByText("Your answer: I don't know", undefined, RERUN);
  expectServedOnScreen(screen.container);
  traffic.refuse = true;
  fireEvent.click(screen.getByRole('radio', { name: '3 Apr 2025' }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await screen.findByRole('alert', undefined, RERUN);
  expect(statusesOf(screen.container, 'S1-L4')).toEqual(['measles ? Needs review', 'mumps ? Needs review', 'rubella ? Needs review']);
  expect(screen.getByText("Your answer: I don't know")).toBeTruthy();
  expect(screen.container.querySelector('fieldset')!.disabled).toBe(false);
});

// Review D-F2: no demo case asks two questions, and a real one would need new recordings, so a stand-in for the case API
// on loopback serves typed payloads for a booklet whose lines 4 and 5 each read 4 March or 3 April.
const READINGS = ['2025-03-04', '2025-04-03'] as const;
const askingAbout = (line: 'S1-L4' | 'S1-L5'): CasePayload => ({
  sources: {
    S1: [
      { id: 'S1-L4', text: 'MMR Priorix 03/04/2025' },
      { id: 'S1-L5', text: 'Varicella Varivax 03/04/2025' },
    ],
  },
  assessment: {
    kind: 'assessed',
    rulesEvaluated: [],
    entries: [
      { line: 'S1-L4', product: { id: 'Priorix', version: 1 }, alias: { id: 'alias:Priorix', version: 1 }, antigens: ['measles'], readings: [...READINGS] },
      { line: 'S1-L5', product: { id: 'VARIVAX', version: 1 }, alias: { id: 'alias:Varivax', version: 1 }, antigens: ['varicella'], readings: [...READINGS] },
    ],
    verdicts: [],
    plan: [],
    question: {
      policy: { id: 'conflicting-date', version: 1 },
      dimension: `date:${line}`,
      text: `Booklet line ${line.slice(-1)} reads 03/04/2025. Is it 4 March or 3 April?`,
      answers: [...READINGS, "I don't know"],
    },
  },
  knowledge: [],
  approvals: [],
});

test('a second question keeps the first answer, starts unanswered and sends the whole set', async () => {
  const served: Record<string, CasePayload> = {
    '[]': askingAbout('S1-L4'),
    '["S1-L4=2025-04-03"]': askingAbout('S1-L5'),
    '["S1-L4=2025-04-03","S1-L5=I don\'t know"]': askingAbout('S1-L5'),
  };
  const sent: string[] = [];
  const standIn = createServer(async (request, response) => {
    let body = '';
    for await (const chunk of request) body += String(chunk);
    const { answers } = JSON.parse(body) as { answers: string[] };
    sent.push(JSON.stringify(answers));
    const payload = served[JSON.stringify(answers)];
    response.writeHead(payload ? 200 : 404, { 'content-type': 'application/json' }).end(JSON.stringify(payload ?? { error: 'not_found' }));
  });
  await new Promise<void>((listening) => standIn.listen(0, '127.0.0.1', listening));
  const { happyDOM } = window as unknown as { happyDOM: { setURL: (url: string) => void } };
  const setURL = (url: string) => happyDOM.setURL(url);
  const home = location.href;
  setURL(`http://127.0.0.1:${(standIn.address() as AddressInfo).port}/?case=two-dates`);
  try {
    const screen = render(<Screen caseId="two-dates" payload={askingAbout('S1-L4')} />);
    fireEvent.click(screen.getByRole('radio', { name: '3 Apr 2025' }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await screen.findByText(/Booklet line 5/, undefined, RERUN);
    expectEveryFactAtItsPath(screen.container, askingAbout('S1-L5'));
    expect(screen.getAllByRole('radio').filter((radio) => (radio as HTMLInputElement).checked)).toEqual([]);
    expect(screen.queryByText(/Your answer/)).toBeNull();
    fireEvent.click(screen.getByRole('radio', { name: "I don't know" }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    await screen.findByText("Your answer: I don't know", undefined, RERUN);
    expectEveryFactAtItsPath(screen.container, askingAbout('S1-L5'));
    expect(sent).toEqual(['["S1-L4=2025-04-03"]', '["S1-L4=2025-04-03","S1-L5=I don\'t know"]']);
  } finally {
    setURL(home);
    await new Promise((closed) => standIn.close(closed));
  }
});
