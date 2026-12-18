import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync } from 'node:fs';
import { expect, test } from 'vitest';

// Spec 011 check 1: tracked text outside data/ holds no email address, home path or NRIC/FIN-shaped id. A name list
// can't be committed without committing the names, so this checks shapes only; names stay with the local check.

const SHAPES = {
  email: /[\w.%+-]+@[\w-]+(\.[\w-]+)*\.[A-Za-z]{2,}/,
  home: /(\/Users\/|\/home\/|[A-Za-z]:\\Users\\)[\w.-]+/,
  // Narrowed past the repository's synthetic ids, all-zero serials and the worked example, rather than an allow-list.
  nric: /\b[STFGM](?!0{6}|1234567)\d{7}[A-Z]\b/,
};

const BINARY = /\.(png|jpe?g|gif|ico|woff2?)$/;

/** Tracked files and new ones not ignored, so a file is scanned before its first commit. */
const files = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { encoding: 'utf8' })
  .split('\n')
  .filter((path) => path && !path.startsWith('data/') && !BINARY.test(path) && existsSync(path));

/** Each file and line where a shape appears, as `path:line: match`. */
const hits = (shape: RegExp) =>
  files.flatMap((path) =>
    readFileSync(path, 'utf8')
      .split('\n')
      .flatMap((text, at) => {
        const found = text.match(shape);
        return found ? [`${path}:${at + 1}: ${found[0]}`] : [];
      }),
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
  expect(probe).toMatch(SHAPES[shape]);
});

// The synthetic ids in the masking tests and specs 004 and 005 are not real: the all-zero serials and the worked example.
test.each(['T0000001A', 'T0000002B', 'T0000009Z', 'S1234567D'])('the synthetic id %s passes', (id) => {
  expect(id).not.toMatch(SHAPES.nric);
});
