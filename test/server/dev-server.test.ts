import { request } from 'node:http';
import type { AddressInfo } from 'node:net';
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createServer } from 'vite';
import { afterAll, beforeAll, expect, test } from 'vitest';

let server: Awaited<ReturnType<typeof createServer>>;
let address: AddressInfo;
beforeAll(async () => {
  server = await createServer({ configFile: resolve('vite.config.ts'), server: { port: 0 }, logLevel: 'silent' });
  await server.listen();
  address = server.httpServer!.address() as AddressInfo;
});
afterAll(() => server.close());

/** A request to the dev server, a GET unless said otherwise, with the Host header given. */
const get = (path: string, host = `127.0.0.1:${address.port}`, method = 'GET') =>
  new Promise<{ status: number; body: string }>((done, fail) => {
    const headers = { host, 'content-type': 'application/json' };
    const sent = request({ host: '127.0.0.1', port: address.port, path, method, headers }, (response) => {
      let body = '';
      response.on('data', (chunk: Buffer) => (body += chunk.toString()));
      response.on('end', () => done({ status: response.statusCode ?? 0, body }));
    });
    sent.on('error', fail);
    sent.end();
  });

// Spec 006 check 1: the dev server that serves the screen serves only web/ and the API, on loopback.
test('the dev server listens on the loopback address only', () => {
  expect(address.address).toBe('127.0.0.1');
});

test.each([
  ['/data/cases/hard-01/identity.json', 'data/cases/hard-01/identity.json'],
  ['/data/cases/hard-01/booklet.txt', 'data/cases/hard-01/booklet.txt'],
  [`/@fs${resolve('data/cases/hard-01/identity.json')}`, 'data/cases/hard-01/identity.json'],
  ['/src/agent/model.ts', 'src/agent/model.ts'],
])('%s is not served', async (path, file) => {
  const { body } = await get(path);
  expect(body).not.toContain((await readFile(file, 'utf8')).trim());
});

// Review A-F1: the allow list is resolved against the root, so an entry that names web/ again would allow web/web and
// refuse every module of the screen. The screen's entry module is served, transformed.
test('a module of the screen in web/ is served', async () => {
  const { status, body } = await get('/main.tsx');
  expect(status).toBe(200);
  expect(body).toContain('createRoot');
});

test('.env is not served', async () => {
  const { status, body } = await get('/.env');
  expect(body).not.toMatch(/DOSE_DESK_/);
  expect(status).not.toBe(500);
});

// Review A-F2: Vite's own refusals name the requested path, the root and the host; each is answered with a fixed body.
const REFUSED = { status: 403, body: 'Not served.\n' };

test('a request naming a foreign host is refused with a fixed body', async () => {
  expect(await get('/', 'evil.example')).toEqual(REFUSED);
});

test('the host check also guards the API, so a page on another name cannot reach it', async () => {
  expect(await get('/api/cases/hard-01/assess', 'evil.example', 'POST')).toEqual(REFUSED);
});

// Spec 009 check 4: the operations API is mounted behind the same host check, on the same loopback server.
test('the operations API is mounted, and the host check guards it too', async () => {
  expect(await get('/api/ops', 'evil.example', 'POST')).toEqual(REFUSED);
  // An empty body reaches the operations boundary (400); the case API would answer 404 for this path.
  expect(await get('/api/ops', undefined, 'POST')).toEqual({ status: 400, body: '{"error":"invalid_input"}' });
});

test('a refused file outside web/ gets a fixed body that names no path', async () => {
  expect(await get(`/@fs${resolve('data/cases/hard-01/identity.json')}`)).toEqual(REFUSED);
});

// Spec 013 check 4: a generated case is reachable through the real server, behind the host check, while its files are not.
test('a generated case is assessed by the API, behind the host check, and its files are still not served', async () => {
  expect(await get('/api/cases/gen-001/assess', 'evil.example', 'POST')).toEqual(REFUSED);
  expect(await get('/api/cases/gen-001/assess', undefined, 'POST')).toEqual({ status: 400, body: '{"error":"invalid_input"}' });
  expect(await get(`/@fs${resolve('data/generated/gen-001/identity.json')}`)).toEqual(REFUSED);
  expect((await get('/data/generated/gen-001/identity.json')).body).not.toContain((await readFile('data/generated/gen-001/identity.json', 'utf8')).trim());
});
