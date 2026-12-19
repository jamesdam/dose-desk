// @vitest-environment happy-dom
import { mkdtemp, readdir } from 'node:fs/promises';
import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import type { AddressInfo } from 'node:net';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { cleanup, fireEvent, render, waitFor, within } from '@testing-library/react';
import { afterAll, afterEach, beforeAll, expect, test, vi } from 'vitest';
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
  const api = caseApi({ cases: 'data/cases', generated: 'data/generated', runs });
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
  expect(radios.map((radio) => radio.closest('label')!.textContent!.trim().split(' — ')[0])).toEqual(['4 Mar 2025', '3 Apr 2025', "I don't know"]);
  expect(new Set(radios.map((radio) => radio.getAttribute('name'))).size).toBe(1);
  const form = group.closest('form')!;
  expect(within(form).getByRole('button', { name: 'Confirm' }).getAttribute('type')).toBe('submit');
});

const checkedAnswers = (container: HTMLElement) =>
  [...container.querySelectorAll<HTMLInputElement>('.question input')].filter((radio) => radio.checked).map((radio) => radio.value);

/** The payload a question was first shown under: its explanation is kept under `asked.<line>.` after the answer. */
const askedOf = (line: string, payload: CasePayload) => ({ [line]: payload });

test.each([
  ['3 Apr 2025', 'S1-L4=2025-04-03', ['measles ✓ Counts', 'mumps ✓ Counts', 'rubella ✓ Counts']],
  ['4 Mar 2025', 'S1-L4=2025-03-04', ["measles ⊘ Doesn't count", "mumps ⊘ Doesn't count", "rubella ⊘ Doesn't count"]],
  ["I don't know", "S1-L4=I don't know", ['measles ? Needs review', 'mumps ? Needs review', 'rubella ? Needs review']],
] as const)('answering %s reruns through the API, shows the new assessment and keeps the question with that answer chosen', async (answer, sent, statuses) => {
  const logged = (await readdir(runs)).length;
  const first = await hard01();
  const screen = render(<Screen caseId="hard-01" payload={first} />);
  fireEvent.click(screen.getByRole('radio', { name: new RegExp(`^${answer}`) }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await screen.findByRole('button', { name: 'Undo answer' }, RERUN);
  expect(statusesOf(screen.container, 'S1-L4')).toEqual(statuses);
  // Check 1: the card stays, with the answer given chosen.
  const chosen = screen.getAllByRole('radio').filter((radio) => (radio as HTMLInputElement).checked);
  expect(chosen.map((radio) => (radio as HTMLInputElement).value)).toEqual([sent.split('=')[1]]);
  expect((await readdir(runs)).length).toBe(logged + 1);
  expect(traffic.sent).toEqual([JSON.stringify({ answers: [sent] })]);
  expectEveryFactAtItsPath(screen.container, JSON.parse(traffic.served.at(-1)!) as CasePayload, askedOf('S1-L4', first));
});

// Check 1: the answer can be changed, and undone, with no reload; each request sends the whole current set.
test('a confirmed answer can be changed, then undone, and each rerun sends the answers as they stand', async () => {
  const screen = render(<Screen caseId="hard-01" payload={await hard01()} />);
  fireEvent.click(screen.getByRole('radio', { name: /^4 Mar 2025/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await screen.findByRole('button', { name: 'Undo answer' }, RERUN);
  expect(statusesOf(screen.container, 'S1-L4')[0]).toBe("measles ⊘ Doesn't count");
  fireEvent.click(screen.getByRole('radio', { name: /^3 Apr 2025/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await waitFor(() => expect(statusesOf(screen.container, 'S1-L4')[0]).toBe('measles ✓ Counts'), RERUN);
  fireEvent.click(screen.getByRole('button', { name: 'Undo answer' }));
  await waitFor(() => expect(statusesOf(screen.container, 'S1-L4')[0]).toBe('measles ? Needs review'), RERUN);
  expect(traffic.sent).toEqual([
    JSON.stringify({ answers: ['S1-L4=2025-03-04'] }),
    JSON.stringify({ answers: ['S1-L4=2025-04-03'] }),
    JSON.stringify({ answers: [] }),
  ]);
  expect(screen.getAllByRole('radio').filter((radio) => (radio as HTMLInputElement).checked)).toEqual([]);
  expect(screen.queryByRole('button', { name: 'Undo answer' })).toBeNull();
});

// Check 2: each answer's outcome and interval sit beside the question, and stay after answering.
test("hard-01 shows both readings' outcomes beside the question and keeps them after an answer", async () => {
  const first = await hard01();
  const screen = render(<Screen caseId="hard-01" payload={first} />);
  const read = () => within(screen.container).getByRole('region', { name: 'Steps' }).querySelector('.question')!.textContent!;
  expect(read()).toMatch(/4 Mar 2025.*Doesn't count.*21 days from S1-L3/);
  expect(read()).toMatch(/3 Apr 2025.*Counts.*51 days from S1-L3/);
  // The line id and the antigens are separate words, not "S1-L4measles".
  expect(read()).toContain('S1-L4 measles, mumps, rubella:');
  expectEveryFactAtItsPath(screen.container, first);
  fireEvent.click(screen.getByRole('radio', { name: /^4 Mar 2025/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await screen.findByRole('button', { name: 'Undo answer' }, RERUN);
  expect(read()).toMatch(/4 Mar 2025.*Doesn't count.*21 days from S1-L3/);
  expect(read()).toMatch(/3 Apr 2025.*Counts.*51 days from S1-L3/);
  expectEveryFactAtItsPath(screen.container, JSON.parse(traffic.served.at(-1)!) as CasePayload, askedOf('S1-L4', first));
});

// Check 5: "I don't know" says what to do next, in words.
test('after "I don\'t know" the screen says to ask a senior nurse and that the case stays held', async () => {
  const screen = render(<Screen caseId="hard-01" payload={await hard01()} />);
  fireEvent.click(screen.getByRole('radio', { name: "I don't know" }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await screen.findByText('Next step: ask a senior nurse to check the booklet. This case stays held for review until a date is confirmed.', undefined, RERUN);
  expect(screen.getByText("Your answer: I don't know")).toBeTruthy();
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
  const first = await hard01();
  const screen = render(<Screen caseId="hard-01" payload={first} />);
  fireEvent.click(screen.getByRole('radio', { name: /^4 Mar 2025/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await waitFor(() => expect(traffic.sent).toHaveLength(1), RERUN);
  const fieldset = screen.container.querySelector('fieldset')!;
  expect(fieldset.disabled).toBe(true);
  expect((screen.getByRole('button', { name: 'Confirm' }) as HTMLButtonElement).disabled).toBe(true);
  fireEvent.submit(fieldset.closest('form')!);
  traffic.release();
  await screen.findByRole('button', { name: 'Undo answer' }, RERUN);
  expect(traffic.sent).toEqual([JSON.stringify({ answers: ['S1-L4=2025-03-04'] })]);
  expect(statusesOf(screen.container, 'S1-L4')).toEqual(["measles ⊘ Doesn't count", "mumps ⊘ Doesn't count", "rubella ⊘ Doesn't count"]);
  expectEveryFactAtItsPath(screen.container, JSON.parse(traffic.served.at(-1)!) as CasePayload, askedOf('S1-L4', first));
});

test('a failed rerun keeps the last assessment and the answer it confirmed, and lets the nurse try again', async () => {
  const first = await hard01();
  const screen = render(<Screen caseId="hard-01" payload={first} />);
  fireEvent.click(screen.getByRole('radio', { name: "I don't know" }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  await screen.findByText("Your answer: I don't know", undefined, RERUN);
  expectEveryFactAtItsPath(screen.container, JSON.parse(traffic.served.at(-1)!) as CasePayload, askedOf('S1-L4', first));
  traffic.refuse = true;
  fireEvent.click(screen.getByRole('radio', { name: /^3 Apr 2025/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
  // Check 10: the server answered and refused; the message says the answer was not saved, and never mentions a run log.
  expect((await screen.findByRole('alert', undefined, RERUN)).textContent).toBe('The answer was not saved. The server could not assess it; try again.');
  expect(statusesOf(screen.container, 'S1-L4')).toEqual(['measles ? Needs review', 'mumps ? Needs review', 'rubella ? Needs review']);
  expect(screen.getByText("Your answer: I don't know")).toBeTruthy();
  expect(screen.container.querySelector('fieldset')!.disabled).toBe(false);
  // Review F1: the card shows the saved answer again, not the one that was refused.
  expect(checkedAnswers(screen.container)).toEqual(["I don't know"]);
});

// Check 10: a server that cannot be reached is told apart from one that refused. A browser's fetch rejects when there is
// no connection; the stand-in rejects the same way.
test('with no server to reach, a confirmation says the answer was not saved and to try again', async () => {
  const screen = render(<Screen caseId="hard-01" payload={await hard01()} />);
  const fetched = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new TypeError('Failed to fetch'));
  try {
    fireEvent.click(screen.getByRole('radio', { name: /^4 Mar 2025/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect((await screen.findByRole('alert', undefined, RERUN)).textContent).toBe('The answer was not saved. The server could not be reached; try again.');
    expect(statusesOf(screen.container, 'S1-L4')[0]).toBe('measles ? Needs review');
    expect(checkedAnswers(screen.container)).toEqual([]);
  } finally {
    fetched.mockRestore();
  }
});

// Review D-F2: no demo case asks two questions, and a real one would need new recordings, so a stand-in for the case API
// on loopback serves typed payloads for a booklet whose lines 4 and 5 each read 4 March or 3 April.
const READINGS = ['2025-03-04', '2025-04-03'] as const;
const askingAbout = (line: 'S1-L4' | 'S1-L5'): CasePayload => ({
  reader: 'replay',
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
  child: { dob: '2023-06-15', visit: '2025-05-20' },
  dueRelations: [],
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
    expectEveryFactAtItsPath(screen.container, askingAbout('S1-L5'), askedOf('S1-L4', askingAbout('S1-L4')));
    // The first card stays with its answer; the second starts unanswered, and each card acts on its own line.
    const cards = [...screen.container.querySelectorAll<HTMLElement>('.question')];
    expect(cards).toHaveLength(2);
    expect([...cards[0]!.querySelectorAll('input')].filter((radio) => radio.checked).map((radio) => radio.value)).toEqual(['2025-04-03']);
    expect([...cards[1]!.querySelectorAll('input')].filter((radio) => radio.checked)).toEqual([]);
    expect(within(cards[1]!).queryByRole('button', { name: 'Undo answer' })).toBeNull();
    fireEvent.click(within(cards[1]!).getByRole('radio', { name: "I don't know" }));
    fireEvent.click(within(cards[1]!).getByRole('button', { name: 'Confirm' }));
    await screen.findByText("Your answer: I don't know", undefined, RERUN);
    expectEveryFactAtItsPath(screen.container, askingAbout('S1-L5'), { ...askedOf('S1-L4', askingAbout('S1-L4')), ...askedOf('S1-L5', askingAbout('S1-L5')) });
    expect(sent).toEqual(['["S1-L4=2025-04-03"]', '["S1-L4=2025-04-03","S1-L5=I don\'t know"]']);
  } finally {
    setURL(home);
    await new Promise((closed) => standIn.close(closed));
  }
});

// Review F2: where verdicts on one date disagree, each distinct outcome shows with the antigens it belongs to; only
// identical ones are shown once.
test('verdicts that disagree about a reading are each shown with their antigen', () => {
  const alternative = (reading: string, outcomes: ('counts' | 'does_not_count')[], days: number) =>
    ({ dimension: 'date:S1-L4', reading, outcomes, intervals: [{ from: 'S1-L3', days }] }) as const;
  const because = {
    rules: [],
    lines: ['S1-L3', 'S1-L4'],
    product: { id: 'M-M-R II', version: 1 },
    alias: { id: 'alias:MMR-II', version: 1 },
    dimensions: ['date:S1-L4'],
  } as const;
  const verdict = (antigen: 'measles' | 'mumps' | 'rubella', mar: ('counts' | 'does_not_count')[], line: 'S1-L4' | 'S1-L5' = 'S1-L4') =>
    ({
      line,
      antigen,
      because,
      status: 'needs_review',
      splitBy: ['date:S1-L4'],
      alternatives: [alternative('2025-03-04', mar, 21), alternative('2025-04-03', ['counts'], 51)],
    }) as const;
  const base = askingAbout('S1-L4');
  const disagreeing: CasePayload = {
    ...base,
    assessment: {
      ...(base.assessment as Extract<CasePayload['assessment'], { kind: 'assessed' }>),
      verdicts: [verdict('measles', ['does_not_count']), verdict('mumps', ['counts']), verdict('rubella', ['counts'])],
    },
  };
  const screen = render(<Screen caseId="disagree" payload={disagreeing} />);
  const text = screen.container.querySelector('.question')!.textContent!;
  expect(text).toMatch(/4 Mar 2025.*S1-L4.*measles.*Doesn't count/);
  expect(text).toMatch(/4 Mar 2025.*S1-L4.*mumps, rubella.*Counts, 21 days/);
  // The 3 April reading is the same for all three, so it is one entry naming all three.
  expect(text).toMatch(/3 Apr 2025.*S1-L4.*measles, mumps, rubella.*Counts, 51 days/);
  expectEveryFactAtItsPath(screen.container, disagreeing);

  // Review 2 F1: the same antigen on two doses can differ, so each outcome names the dose (the verdict's line) it is about.
  // Three MMR entries: answering S1-L4's date 4 Mar leaves S1-L4 not counting and S1-L5, a later dose, counting.
  const threeEntries: CasePayload = {
    ...base,
    assessment: {
      ...(base.assessment as Extract<CasePayload['assessment'], { kind: 'assessed' }>),
      verdicts: [verdict('measles', ['does_not_count']), verdict('measles', ['counts'], 'S1-L5')],
    },
  };
  cleanup();
  const lines = render(<Screen caseId="three-entries" payload={threeEntries} />);
  const entries = [...lines.container.querySelectorAll('.question label')].find((label) => label.textContent!.trim().startsWith('4 Mar 2025'))!;
  const effects = [...entries.querySelectorAll('.effect')].map((effect) => effect.textContent!);
  expect(effects).toHaveLength(2);
  expect(effects[0]).toMatch(/S1-L4.*measles.*Doesn't count/);
  expect(effects[1]).toMatch(/S1-L5.*measles.*Counts/);
  expectEveryFactAtItsPath(lines.container, threeEntries);
});
