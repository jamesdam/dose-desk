import fc from 'fast-check';
import { readdir, readFile } from 'node:fs/promises';
import { expect, test } from 'vitest';
import { mask } from '../../src/agent/mask.ts';
import { bookletLines } from '../../src/data/booklet.ts';
import { readChild } from '../../src/data/child.ts';
import { assess } from '../../src/decide/assess.ts';
import { decide } from '../../src/decide/inputs.ts';
import { verify } from '../../src/decide/verify.ts';
import type { Answer, Pointer } from '../../src/types.ts';
import { CURRENT } from '../knowledge/current.ts';
import { APPROVALS, CHILD, history, PROPERTY_TIMEOUT_MS, withUnsupported } from './histories.ts';

/** The approvals as given, and in the knowledge base's order. */
const shuffled = fc.shuffledSubarray([...APPROVALS]).map((approvals) => ({ approvals, inOrder: APPROVALS.filter((approval) => approvals.includes(approval)) }));

/** A history with an answer for each ambiguous date (a reading, or "I don't know"), in line order and shuffled. */
const answered = fc.oneof(history, withUnsupported).chain(({ entries, travel }) =>
  fc
    .tuple(
      ...entries
        .filter((entry) => entry.readings.length > 1)
        .map((entry) => fc.constantFrom<Answer['reading']>(...entry.readings, "I don't know").map((reading): Answer => ({ line: entry.line, reading }))),
    )
    .chain((answers) =>
      fc.shuffledSubarray(answers, { minLength: answers.length }).map((reordered) => ({
        entries,
        // Travel goes only on a dose R7 could judge: one with measles, or an unsupported entry.
        travel: travel.filter((line) => entries.some((entry) => entry.line === line && (!('antigens' in entry) || entry.antigens.includes('measles')))),
        answers,
        reordered,
      })),
    ),
);

// Invariant 9, ADR 0011: the same answers and approvals in any order give a byte-identical assessment. Both runs are in
// memory, on entries, answers and approvals alone: decide is given no model client, so the rerun makes no model call.
test(
  'shuffled answers and approvals give byte-identical JSON',
  () => {
    fc.assert(
      fc.property(answered, shuffled, ({ entries, travel, answers, reordered }, { approvals, inOrder }) => {
        // Generated entries have no booklet text: each date is written as its readings.
        const evidence = {
          kind: 'verified',
          entries,
          written: new Map(entries.map((entry) => [entry.line, entry.readings.join(' or ')])),
          leads: [],
          links: [],
        } as const;
        expect(JSON.stringify(decide(evidence, CHILD, { answers: reordered, travel, approvals }))).toBe(
          JSON.stringify(decide(evidence, CHILD, { answers, travel, approvals: inOrder })),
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
  const identity = JSON.parse(await readFile(`${dir}/identity.json`, 'utf8'));
  const maskedLines = lines.map((line) => ({ id: line.id, text: mask(line.text, identity) }));
  const [file] = await readdir(`${dir}/recordings`);
  const reply = JSON.parse(await readFile(`${dir}/recordings/${file}`, 'utf8')) as { content: [{ input: string }] };
  const { entries: pointers } = JSON.parse(reply.content[0].input) as { entries: Pointer[] };
  const child = await readChild(`${dir}/child.json`);
  const assessed = (given: readonly Pointer[], approvals: typeof APPROVALS) => {
    const verified = verify({ entries: given }, lines, maskedLines, { lines: [], masked: [] });
    return JSON.stringify(verified.kind === 'verified' ? assess(verified.entries, child, [], [], { ...CURRENT, approvals }) : verified);
  };
  const repeated = fc.subarray(pointers).chain((repeats) => fc.shuffledSubarray([...pointers, ...repeats], { minLength: pointers.length + repeats.length }));
  fc.assert(
    fc.property(repeated, shuffled, (given, { approvals, inOrder }) => {
      expect(assessed(given, approvals)).toBe(assessed(pointers, inOrder));
    }),
  );
});
