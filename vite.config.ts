import type { ServerResponse } from 'node:http';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vite';
import { caseApi } from './src/server/api.ts';
import { opsApi } from './src/server/ops.ts';

const api = caseApi({ cases: 'data/cases', generated: 'data/generated', runs: 'runs' });
const ops = opsApi({ cases: 'data/generated', runs: 'runs', clock: () => new Date() });
const REFUSED = 'Not served.\n';
const ANSWERING = ['writeHead', 'write', 'end'] as const;

/**
 * Vite's refusals and errors quote the requested path, the root or the host (review A-F2), so every response with an
 * error status is sent with a fixed body instead. The API writes its own fixed JSON, so it gets the methods back.
 */
function withFixedRefusals(response: ServerResponse) {
  const original = { writeHead: response.writeHead, write: response.write, end: response.end };
  const refused = () => response.statusCode >= 400;
  response.writeHead = function (this: ServerResponse, status: number, ...rest: unknown[]) {
    if (status < 400) return (original.writeHead as (...args: unknown[]) => ServerResponse).call(this, status, ...rest);
    this.statusCode = status;
    return this;
  } as ServerResponse['writeHead'];
  response.write = function (this: ServerResponse, ...args: unknown[]) {
    return refused() || (original.write as (...args: unknown[]) => boolean).apply(this, args);
  } as ServerResponse['write'];
  response.end = function (this: ServerResponse, ...args: unknown[]) {
    if (!refused()) return (original.end as (...args: unknown[]) => ServerResponse).apply(this, args);
    // Node writes the head through writeHead when the body is sent, so the real methods come back first.
    for (const method of ANSWERING) Reflect.deleteProperty(this, method);
    for (const header of this.getHeaderNames()) this.removeHeader(header);
    this.setHeader('content-type', 'text/plain');
    return this.end(REFUSED);
  } as ServerResponse['end'];
}

// Spec 006 check 1: only web/ and the API are served, on loopback. With the repo as root, Vite would serve the case
// files, identity included; .env is never loaded, so the API is always replay.
export default defineConfig({
  root: 'web',
  publicDir: false,
  envDir: false,
  // Vite's default allow list is the package root, the repo, so /@fs/ would serve the case files. Entries resolve
  // against the root, so '.' allows web/ alone.
  server: { host: '127.0.0.1', fs: { strict: true, allow: ['.'] } },
  plugins: [
    tailwindcss(),
    {
      name: 'case-api',
      configureServer(server) {
        // Ahead of Vite's own listener, so the host check's refusal is covered too.
        server.httpServer?.prependListener('request', (_request, response: ServerResponse) => withFixedRefusals(response));
        server.middlewares.use((request, response, next) => {
          if (!request.url?.startsWith('/api/')) return next();
          for (const method of ANSWERING) Reflect.deleteProperty(response, method);
          void (new URL(request.url, 'http://127.0.0.1').pathname === '/api/ops' ? ops : api)(request, response);
        });
      },
    },
  ],
});
