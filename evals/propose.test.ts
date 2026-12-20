import { mkdtemp, readdir, readFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { beforeAll, expect, test } from 'vitest';
import { settingsFrom } from '../src/agent/model.ts';
import { bookletLines } from '../src/data/booklet.ts';
import { aliasesIn } from '../src/knowledge/products.ts';
import { PROPOSALS, proposeAll } from './propose.ts';

// Spec 017 check 1: the committed proposals are what replaying the recorded calls writes, so no name is hand-edited in.
let fresh = '';
beforeAll(async () => {
  fresh = await proposeAll(settingsFrom({ DOSE_DESK_MODEL: 'small' }), await mkdtemp(join(tmpdir(), 'runs-')));
}, 60_000);

test('the committed model proposals equal a replay of the recorded calls', async () => {
  expect(fresh).toBe(await readFile(PROPOSALS, 'utf8'));
});

// A line naming two products is unreadable and escalates its case, so no proposal may make one.
test('no booklet line names two products once the proposals join the table', async () => {
  const twice: string[] = [];
  for (const set of ['data/cases', 'data/generated']) {
    for (const id of await readdir(set, { withFileTypes: true })) {
      if (!id.isDirectory()) continue;
      for (const line of bookletLines(await readFile(join(set, id.name, 'booklet.txt'), 'utf8')))
        if (aliasesIn(line.text).length > 1) twice.push(`${id.name} ${line.id}`);
    }
  }
  expect(twice).toEqual([]);
});
