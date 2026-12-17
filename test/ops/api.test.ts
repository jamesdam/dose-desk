import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, expect, test } from 'vitest';
import { opsApi } from '../../src/server/ops.ts';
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
  return { runs, post, ops: (approvals: unknown[]) => post(JSON.stringify({ approvals })) };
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
});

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
