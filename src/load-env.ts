import { existsSync } from 'node:fs';

// Preloaded by the `cli` script only, so a run started any other way never reads a .env (spec 005 check 3). Node's own
// flag prints a notice when the file is missing, and a checkout needs no .env to replay.
if (existsSync('.env')) process.loadEnvFile('.env');
