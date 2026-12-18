import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

// Spec 011 check 1: tracked text outside data/ holds no email address, home path or NRIC/FIN-shaped id. A name list
// can't be committed without committing the names, so this checks shapes only; names stay with the local check.

// The four synthetic ids of the masking tests and specs 004 and 005, compared as spec 005 masks: any case, no separators.
const SYNTHETIC = new Set(['T0000001A', 'T0000002B', 'T0000009Z', 'S1234567D']);
// As the masking step's shape (spec 005, decision 4): any case, spaces or hyphens between the parts, and a prefix such as
// `ID` glued on. Unlike masking, it stops at a digit before or a letter or digit after, so hex hashes don't match.
const ID = /(?<![0-9])[STFGM][\s-]*\d{7}[\s-]*[A-Z](?![0-9A-Z])/gi;

/** Whether a line holds each shape. Every id on the line is checked, so a synthetic one can't hide a real one after it. */
const SHAPES = {
  email: (line: string) => /[\w.%+-]+@[\w-]+(\.[\w-]+)*\.[A-Za-z]{2,}/.test(line),
  home: (line: string) => /(\/Users\/|\/home\/|[A-Za-z]:\\Users\\)[\w.-]+/.test(line),
  nric: (line: string) => [...line.matchAll(ID)].some(([id]) => !SYNTHETIC.has(id.replace(/[\s-]/g, '').toUpperCase())),
};

const BINARY = /\.(png|jpe?g|gif|ico|woff2?)$/;

/** Tracked files and new ones not ignored, so a file is scanned before its first commit. */
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
  .split('\n')
  .filter((path) => path && !path.startsWith('data/') && !BINARY.test(path) && existsSync(path));

/** Each file and line where a shape appears, as `path:line: match`. */
const hits = (holds: (line: string) => boolean) =>
  files.flatMap((path) =>
    readFileSync(path, 'utf8')
      .split('\n')
      .flatMap((text, at) => (holds(text) ? [`${path}:${at + 1}: ${text}`] : [])),
  );

test.each(Object.keys(SHAPES) as (keyof typeof SHAPES)[])('no tracked text file outside data/ holds a %s', (shape) => {
  expect(hits(SHAPES[shape])).toEqual([]);
});

// The probes are built from parts, so this file never holds the shapes it looks for.
test.each([
  ['email', ['someone', 'example.org'].join('@')],
  ['home', ['', 'Users', 'someone', 'work'].join('/')],
  ['home', ['', 'home', 'someone'].join('/')],
  ['nric', 'S' + '9812345' + 'K'],
  ['nric', 'F' + '0412345' + 'N'],
] as const)('the %s shape catches %s', (shape, probe) => {
  expect(SHAPES[shape](probe)).toBe(true);
});

// Review finding 1: spec 005's case and separator variants, near misses of the synthetic ids, and a leak after one.
const real = ['S', '9812345', 'K'];
test.each([
  real.join('').toLowerCase(),
  real.join('-'),
  real.join(' '),
  'ID' + real.join(''),
  'T' + '1234567' + 'D',
  'S' + '1234567' + 'E',
  'T' + '0000003' + 'A',
  'T0000001A then ' + real.join(''),
  real.join('') + '.',
])('the nric shape catches %s', (probe) => {
  expect(SHAPES.nric(probe)).toBe(true);
});

// The four synthetic ids pass in the forms the masking tests write them; nothing else does.
test.each(['T0000001A', 'T0000002B', 'T0000009Z', 'S1234567D', 't0000001a', 'T-0000001-A', 'IDT0000001A'])('the synthetic id %s passes', (id) => {
  expect(SHAPES.nric(id)).toBe(false);
});
