import fc from 'fast-check';
import { readdir, readFile } from 'node:fs/promises';
import { expect, test } from 'vitest';
import { buildRequest } from '../../src/agent/request.ts';
import { bookletLines } from '../../src/data/booklet.ts';
import { readChild } from '../../src/data/child.ts';
import { assess } from '../../src/decide/assess.ts';
import { verify } from '../../src/decide/verify.ts';
import type { Pointer } from '../../src/types.ts';
import { CURRENT } from '../knowledge/current.ts';
import { APPROVALS, CHILD, history, PROPERTY_TIMEOUT_MS, withUnsupported } from './histories.ts';

/** The approvals as given, and in the knowledge base's order. */
const shuffled = fc.shuffledSubarray([...APPROVALS]).map((approvals) => ({ approvals, inOrder: APPROVALS.filter((approval) => approvals.includes(approval)) }));

// Invariant 9, ADR 0011: the same approvals in any order give a byte-identical assessment. Both runs are in memory, on
// entries and approvals alone: the engine is given no model client, so the rerun makes no model call.
test(
  'shuffled approvals give byte-identical JSON',
  () => {
    fc.assert(
      fc.property(fc.oneof(history, withUnsupported), shuffled, ({ entries, travel }, { approvals, inOrder }) => {
        expect(JSON.stringify(assess(entries, CHILD, travel, { ...CURRENT, approvals }))).toBe(
          JSON.stringify(assess(entries, CHILD, travel, { ...CURRENT, approvals: inOrder })),
        );
      }),
    );
  },
  PROPERTY_TIMEOUT_MS,
);

// hard-01's recorded pointers, shuffled and repeated, verified against its booklet in memory with shuffled approvals.
test('shuffled and repeated pointers, with shuffled approvals, give byte-identical JSON', async () => {
  const dir = 'data/cases/hard-01';
  const lines = bookletLines(await readFile(`${dir}/booklet.txt`, 'utf8'));
  const { maskedLines } = buildRequest(lines, JSON.parse(await readFile(`${dir}/identity.json`, 'utf8')));
  const [file] = await readdir(`${dir}/recordings`);
  const { entries: pointers } = JSON.parse(await readFile(`${dir}/recordings/${file}`, 'utf8')) as { entries: Pointer[] };
  const child = await readChild(`${dir}/child.json`);
  const assessed = (given: readonly Pointer[], approvals: typeof APPROVALS) => {
    const verified = verify({ entries: given }, lines, maskedLines);
    return JSON.stringify(verified.kind === 'verified' ? assess(verified.entries, child, [], { ...CURRENT, approvals }) : verified);
  };
  const repeated = fc.subarray(pointers).chain((repeats) => fc.shuffledSubarray([...pointers, ...repeats], { minLength: pointers.length + repeats.length }));
  fc.assert(
    fc.property(repeated, shuffled, (given, { approvals, inOrder }) => {
      expect(assessed(given, approvals)).toBe(assessed(pointers, inOrder));
    }),
  );
});
