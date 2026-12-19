import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { request } from 'node:http';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { isoDateOf, opsApi } from '../../src/server/ops.ts';
import type { OpsPayload } from '../../src/types.ts';
import { serve } from '../server/serve.ts';

let close = async () => {};
afterEach(() => close());

// 17:30 UTC is 01:30 the next day in Singapore, so a UTC date would be a day early.
const CLOCK = () => new Date('2026-12-17T17:30:00Z');
const MMR_II = { item: { id: 'alias:MMR-II', version: 1 }, role: 'medical lead', basis: 'Same product as M-M-R II; synthetic sign-off' };

/** Starts the operations API over the S5a cases, logging to a fresh directory, and posts to it. */
async function api() {
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  const server = await serve(opsApi({ cases: 'data/generated', runs, clock: CLOCK }));
  close = server.close;
  const post = (body: string, { path = '/api/ops', type = 'application/json' } = {}) =>
    fetch(`${server.base}${path}`, { method: 'POST', headers: { 'content-type': type }, body });
  /** Sends the body's bytes in two writes, split at the byte given, as a client may. */
  const postSplit = (body: Buffer, at: number) =>
    new Promise<{ status: number; body: string }>((done, fail) => {
      const sent = request(`${server.base}/api/ops`, { method: 'POST', headers: { 'content-type': 'application/json' } }, (response) => {
        let text = '';
        response.on('data', (chunk: Buffer) => (text += chunk.toString()));
        response.on('end', () => done({ status: response.statusCode ?? 0, body: text }));
      });
      sent.on('error', fail);
      sent.write(body.subarray(0, at));
      setTimeout(() => sent.end(body.subarray(at)), 50);
    });
  return { runs, post, postSplit, ops: (approvals: unknown[]) => post(JSON.stringify({ approvals })) };
}
const fixed = async (response: Response) => ({ status: response.status, type: response.headers.get('content-type'), body: await response.text() });
const INVALID = { status: 400, type: 'application/json', body: '{"error":"invalid_input"}' };

// Spec 009 check 4: the server dates each record in Singapore time and marks it simulated; only a mapping awaiting
// approval is accepted (the recorded demo decision), and every refusal has a fixed body.
test('a mapping approval is dated by the server in Singapore time, marked simulated, and returned with the payload', async () => {
  const { ops } = await api();
  const response = await ops([MMR_II]);
  expect(response.status).toBe(200);
  const payload = (await response.json()) as OpsPayload;
  expect(payload.approvals).toEqual([{ ...MMR_II, date: '2026-12-18', simulated: true }]);
}, 30_000);

test.each([
  ['a blank basis', { ...MMR_II, basis: '  ' }],
  ['another role', { ...MMR_II, role: 'senior nurse' }],
  ['an unknown item', { ...MMR_II, item: { id: 'alias:Prioriks', version: 1 } }],
  ['an approved item', { ...MMR_II, item: { id: 'alias:Priorix', version: 1 } }],
  ['a stale version', { ...MMR_II, item: { id: 'alias:MMR-II', version: 2 } }],
  ['a proposed rule', { ...MMR_II, item: { id: 'P4', version: 1 } }],
  ['a policy', { ...MMR_II, item: { id: 'possible-same-dose', version: 1 } }],
  ['a date of its own', { ...MMR_II, date: '2026-01-01' }],
  ['another extra field', { ...MMR_II, simulated: true }],
  ["a basis holding a case's identity value", { ...MMR_II, basis: 'Checked with Quayut Quathu' }],
])('%s is refused with a fixed 400', async (_, record) => {
  const { ops } = await api();
  expect(await fixed(await ops([record]))).toEqual(INVALID);
});

test('a body that is not the approvals list is refused with a fixed 400', async () => {
  const { post } = await api();
  for (const body of ['not json', '{}', '{"approvals":{}}', '{"approvals":[null]}']) expect(await fixed(await post(body)), body).toEqual(INVALID);
});

test('the boundary is the case API one: 415 for another content type, 413 over 64 KiB, 404 for another path', async () => {
  const { post } = await api();
  expect(await fixed(await post('{"approvals":[]}', { type: 'text/plain' }))).toEqual({
    status: 415,
    type: 'application/json',
    body: '{"error":"unsupported_media_type"}',
  });
  expect(await fixed(await post(JSON.stringify({ approvals: [], pad: 'x'.repeat(70_000) })))).toEqual({
    status: 413,
    type: 'application/json',
    body: '{"error":"too_large"}',
  });
  expect(await fixed(await post('{"approvals":[]}', { path: '/api/ops/x' }))).toEqual({ status: 404, type: 'application/json', body: '{"error":"not_found"}' });
});

// Code review of PR A2, finding 1 (critical): the body is decoded once, as strict UTF-8, so a character split across
// two chunks is read whole. Decoded per chunk, a basis of one no-break space became two replacement characters, which
// passed the blank check and approved the mapping.
const bodyWith = (basis: string) => Buffer.from(JSON.stringify({ approvals: [{ ...MMR_II, basis }] }));
const insideFirst = (body: Buffer, char: string) => body.indexOf(Buffer.from(char)) + 1;

test('a basis of a no-break space alone is blank, however its bytes are split', async () => {
  const { postSplit } = await api();
  const body = bodyWith('\u00a0');
  for (const at of [body.length - 1, insideFirst(body, '\u00a0')])
    expect(await postSplit(body, at), String(at)).toEqual({ status: 400, body: '{"error":"invalid_input"}' });
});

test('a multilingual basis split inside a character is read, returned and logged whole', async () => {
  const { postSplit, runs } = await api();
  const basis = 'Gleiches Produkt wie M-M-R II, geprüft; 同一产品';
  const body = bodyWith(basis);
  for (const char of ['ü', '同']) {
    const response = await postSplit(body, insideFirst(body, char));
    expect(response.status, char).toBe(200);
    expect((JSON.parse(response.body) as OpsPayload).approvals[0]!.basis, char).toBe(basis);
  }
  for (const log of await readdir(runs))
    expect((JSON.parse(await readFile(join(runs, log), 'utf8')) as { approvals: { basis: string }[] }).approvals[0]!.basis).toBe(basis);
}, 30_000);

test('a body that is not UTF-8 is refused with a fixed 400', async () => {
  const { postSplit } = await api();
  const body = Buffer.concat([
    Buffer.from('{"approvals":[{"item":{"id":"alias:MMR-II","version":1},"role":"medical lead","basis":"'),
    Buffer.from([0xff]),
    Buffer.from('"}]}'),
  ]);
  expect(await postSplit(body, 10)).toEqual({ status: 400, body: '{"error":"invalid_input"}' });
});

// Code review of PR A2, finding 2: the body and each item carry only the fields asked for.
test('an extra field at the body root or inside the item is refused with a fixed 400', async () => {
  const { post } = await api();
  for (const body of [{ approvals: [MMR_II], date: '2026-01-01' }, { approvals: [{ ...MMR_II, item: { ...MMR_II.item, date: '2026-01-01' } }] }])
    expect(await fixed(await post(JSON.stringify(body))), JSON.stringify(body)).toEqual(INVALID);
});

// Code review of PR A2, finding 3: the date is built from its named parts, never from a locale's display order.
test('a date is read from its year, month and day parts, whatever order a locale shows them in', () => {
  const instant = new Date('2026-12-17T17:30:00Z');
  for (const locale of ['en-US', 'de-DE', 'ja-JP', 'ar-EG'])
    expect(
      isoDateOf(
        new Intl.DateTimeFormat(locale, {
          timeZone: 'Asia/Singapore',
          year: 'numeric',
          month: '2-digit',
          day: '2-digit',
          calendar: 'gregory',
          numberingSystem: 'latn',
        }).formatToParts(instant),
      ),
      locale,
    ).toBe('2026-12-18');
});

// Spec 013 check 9: the basis is at most 500 characters as the browser counts them (UTF-16 units, as the textarea's
// limit does); one more is refused with its own fixed 400, so the screen can say why.
test('a basis of 500 characters is accepted and 501 is refused with its own fixed 400', async () => {
  const { ops } = await api();
  expect((await ops([{ ...MMR_II, basis: 'x'.repeat(500) }])).status).toBe(200);
  expect(await fixed(await ops([{ ...MMR_II, basis: 'x'.repeat(501) }]))).toEqual({
    status: 400,
    type: 'application/json',
    body: '{"error":"basis_too_long"}',
  });
}, 30_000);
