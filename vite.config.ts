import { defineConfig } from 'vite';
import { caseApi } from './src/server/api.ts';

const api = caseApi({ cases: 'data/cases', runs: 'runs' });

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
    {
      name: 'case-api',
      configureServer(server) {
        server.middlewares.use((request, response, next) => (request.url?.startsWith('/api/') ? void api(request, response) : next()));
      },
    },
  ],
});
