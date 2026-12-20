import { mkdir, mkdtemp, readdir, readFile, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { expect, test } from 'vitest';
import { leaks } from '../../src/agent/mask.ts';
import { settingsFrom } from '../../src/agent/model.ts';
import { checkProposal, gather, proposalsIn } from '../../src/agent/propose.ts';
import type { Line } from '../../src/types.ts';
import { COMPLETION, endpoint, ENDPOINT_ENV, IDENTITY } from '../planted.ts';

const LINE: Line = { id: 'S1-L3', text: 'SRP Prioriks 14/10/2026 Lot WT562H' };
const reply = (fields: object) => JSON.stringify({ text: 'Prioriks', product: 'Priorix', reason: 'A transliteration of Priorix.', ...fields });

test('a reply naming a catalogue product written in the line is a proposal', () => {
  expect(checkProposal(reply({}), LINE)).toEqual({ kind: 'proposed', text: 'Prioriks', product: 'Priorix', reason: 'A transliteration of Priorix.' });
});

// Spec 017 check 2: one test per rejection; the model's words never reach the table unchecked.
test.each([
  ['no product', reply({ product: null }), 'no_product'],
  ['a product outside the catalogue', reply({ product: 'Priorix-Tetra' }), 'not_in_catalogue'],
  ['a name not written in the line', reply({ text: 'Priorics' }), 'not_in_line'],
  ['part of a word only', reply({ text: 'Priori' }), 'not_in_line'],
  ['prose instead of JSON', 'It is most likely Priorix.', 'unreadable'],
])('a reply with %s is rejected', (_kind, text, why) => {
  expect(checkProposal(text, LINE)).toEqual({ kind: 'rejected', why });
});

test('a name the curated table already has is rejected as existing', () => {
  expect(checkProposal(reply({ text: 'Priorix' }), { id: 'S1-L3', text: 'MMR Priorix 14/10/2026' })).toEqual({ kind: 'rejected', why: 'existing_alias' });
});

const proposed = (text: string, product: 'Priorix' | 'VARIVAX', at: string, line: string) => ({
  case: at,
  line: { id: 'S1-L3' as const, text: line },
  outcome: { kind: 'proposed' as const, text, product, reason: `${text} is ${product}.` },
});

// Two names on one line would make it unreadable, so a longer name holding a shorter one for the same product merges
// into it, and a name the model gave two products is not proposed at all.
test('proposals across cases merge by name, keep the shorter of two nested names, and drop a name given two products', () => {
  expect(
    gather([
      proposed('Prioriks', 'Priorix', 'gen-002', 'MMR Prioriks 01/10/2026'),
      proposed('SRP Prioriks', 'Priorix', 'gen-001', 'SRP Prioriks 14/10/2026'),
      proposed('Varivaks', 'VARIVAX', 'gen-003', 'Varicela Varivaks 19/09/2026'),
      proposed('Varivaks', 'Priorix', 'gen-004', 'MMR Varivaks 19/09/2026'),
      { case: 'gen-005', line: { id: 'S1-L3', text: 'MMR Zentivax 02/03/2026' }, outcome: { kind: 'rejected', why: 'no_product' } },
    ]),
  ).toEqual([
    {
      text: 'Prioriks',
      product: 'Priorix',
      reason: 'Prioriks is Priorix.',
      evidence: [
        { case: 'gen-001', line: 'S1-L3', text: 'SRP Prioriks 14/10/2026' },
        { case: 'gen-002', line: 'S1-L3', text: 'MMR Prioriks 01/10/2026' },
      ],
    },
  ]);
});

async function caseWith(booklet: string) {
  const dir = await mkdtemp(join(tmpdir(), 'case-'));
  await writeFile(join(dir, 'booklet.txt'), booklet);
  await writeFile(join(dir, 'identity.json'), JSON.stringify(IDENTITY));
  return dir;
}

// Spec 017 check 3: the step asks about each line no curated alias matches, masked and leak-scanned, records and logs it.
test('the proposal step asks once per unknown line, masked, and records and logs each call', async () => {
  const dir = await caseWith(`Name: ${IDENTITY.name}  ID: ${IDENTITY.id}\nImmunisation record\nMMR Priorix 11 Feb 2025\nSRP Prioriks 14/10/2026\n`);
  const recordings = join(await mkdtemp(join(tmpdir(), 'recordings-')), 'case');
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  const { bodies, fetch } = endpoint({ ...COMPLETION, choices: [{ index: 0, message: { role: 'assistant', content: reply({}) }, finish_reason: 'stop' }] });
  const settings = settingsFrom({ ...ENDPOINT_ENV, DOSE_DESK_MODE: 'record' });

  const found = await proposalsIn(dir, { settings, recordings, runs, fetch });

  expect(found).toEqual([
    {
      case: basename(dir),
      line: { id: 'S1-L4', text: 'SRP Prioriks 14/10/2026' },
      outcome: { kind: 'proposed', text: 'Prioriks', product: 'Priorix', reason: 'A transliteration of Priorix.' },
    },
  ]);
  expect(bodies).toHaveLength(1);
  expect(leaks(JSON.parse(bodies[0]!), IDENTITY)).toBe(false);
  expect(await readdir(recordings)).toHaveLength(1);
  const [log] = await readdir(runs);
  const events = (await readFile(join(runs, log!), 'utf8'))
    .trim()
    .split('\n')
    .map((line) => JSON.parse(line).event);
  expect(events).toEqual(['model_call', 'proposal']);
});

test('a case whose every dose line has a known name makes no call', async () => {
  const dir = await caseWith('Name: x  ID: y\nImmunisation record\nMMR Priorix 11 Feb 2025\n');
  await writeFile(join(dir, 'identity.json'), JSON.stringify({ name: 'Zed Quill', id: 'T0000009Z' }));
  const recordings = join(await mkdtemp(join(tmpdir(), 'recordings-')), 'case');
  await mkdir(recordings);
  const { bodies, fetch } = endpoint();
  const settings = settingsFrom({ ...ENDPOINT_ENV, DOSE_DESK_MODE: 'record' });
  expect(await proposalsIn(dir, { settings, recordings, runs: await mkdtemp(join(tmpdir(), 'runs-')), fetch })).toEqual([]);
  expect(bodies).toEqual([]);
});
