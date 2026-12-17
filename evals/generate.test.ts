import { mkdir, mkdtemp, readdir, readFile, rm, symlink, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';
import { leaks } from '../src/agent/mask.ts';
import { dateLikeMatches, writtenDates } from '../src/data/dates.ts';
import { generate } from './generate.ts';
import { generated, PREFIX } from './tree.ts';

// Each test here generates 300 cases up to three times, which takes seconds while the whole suite shares the machine.
const GENERATING = 30_000;

// Spec 007 check 1: the same seed gives the same paths and bytes; another seed gives other cases.
test(
  'a seed generates the same files twice, and another seed differs',
  async () => {
    const [first, second, other] = [await generated(7), await generated(7), await generated(8)];
    expect(first.size).toBeGreaterThan(0);
    expect([...second.keys()]).toEqual([...first.keys()]);
    for (const [path, bytes] of first) expect(second.get(path)?.equals(bytes), path).toBe(true);
    expect([...first].some(([path, bytes]) => !other.get(path)?.equals(bytes))).toBe(true);
  },
  GENERATING,
);

// Review finding 5: each generated set is about 19 MiB, so none outlives its test.
test('no generated set is left in the temporary directory', async () => {
  const name = PREFIX.slice(tmpdir().length + 1);
  expect((await readdir(tmpdir())).filter((entry) => entry.startsWith(name))).toEqual([]);
});

// Review finding 1: the generator deletes nothing, so a mistaken --out costs nothing. It writes only into an absent or
// empty generated/ and expected/generated/, and refuses before writing anything otherwise.
test(
  'an output already holding a file, even one named like generated output, is refused with nothing written',
  async () => {
    for (const held of [join('generated', 'index.json'), join('expected', 'generated', 'gen-001.json'), join('generated', 'gen-001', 'booklet.txt')]) {
      const out = await mkdtemp(PREFIX);
      try {
        await mkdir(join(out, held, '..'), { recursive: true });
        await writeFile(join(out, held), 'not generated');
        await expect(generate(7, out), held).rejects.toThrow('remove it first');
        expect(await readFile(join(out, held), 'utf8')).toBe('not generated');
        expect((await readdir(out, { recursive: true, withFileTypes: true })).filter((entry) => entry.isFile()).length, held).toBe(1);
      } finally {
        await rm(out, { recursive: true, force: true });
      }
    }
  },
  GENERATING,
);

test(
  'an output with empty generated directories is written',
  async () => {
    const out = await mkdtemp(PREFIX);
    try {
      await mkdir(join(out, 'generated'));
      await mkdir(join(out, 'expected', 'generated'), { recursive: true });
      await generate(7, out);
      expect((await readdir(join(out, 'generated'))).length).toBe(301);
    } finally {
      await rm(out, { recursive: true, force: true });
    }
  },
  GENERATING,
);

test(
  'a symbolic link to a directory holding a file is refused, and the file survives',
  async () => {
    const [out, elsewhere] = [await mkdtemp(PREFIX), await mkdtemp(PREFIX)];
    try {
      await writeFile(join(elsewhere, 'notes.txt'), 'not generated');
      await symlink(elsewhere, join(out, 'generated'));
      await expect(generate(7, out)).rejects.toThrow('remove it first');
      expect(await readFile(join(elsewhere, 'notes.txt'), 'utf8')).toBe('not generated');
    } finally {
      await Promise.all([out, elsewhere].map((dir) => rm(dir, { recursive: true, force: true })));
    }
  },
  GENERATING,
);

type Indexed = { case: string; clinic: string; visit: string };
type Expected = {
  template: string;
  format: string;
  language: string;
  history: { product: { id: string }; date: string }[];
  verdicts: { line: string; antigen: string; status?: string; rules?: string[]; accepted?: string[] }[];
  plans: { antigen: string; status: string; rules: string[] }[];
  injections: {
    kind: string;
    lines: string[];
    readings?: { date: string; status: string; rules: string[]; withinChildDates: boolean }[];
    written?: string;
    clean?: { status: string; rules: string[] };
    jointly?: string[][];
  }[];
  pairs: string[][];
  leads: string[];
  question: string | null;
  approvals: { item: { id: string; version: number }; verdicts: Expected['verdicts']; plans: Expected['plans'] }[];
};

const OUTCOME_CHANGING = ['ambiguous-date', 'unknown-alias', 'duplicate', 'conflict'];
const MMR = ['measles', 'mumps', 'rubella'];

const PARSED = ['dd/mm/yyyy', 'd Mon yyyy'];
const lineText = (booklet: string[], line: string) => booklet[Number(line.slice('S1-L'.length)) - 1]!;

const MONTH_WORDS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const ENTRY_DATE = {
  'dd/mm/yyyy': /^\d{2}\/\d{2}\/\d{4}$/,
  'd Mon yyyy': /^\d{1,2} [A-Z][a-z]{2} \d{4}$/,
  'yyyy-mm-dd': /^\d{4}-\d{2}-\d{2}$/,
  'dd.mm.yyyy': /^\d{2}\.\d{2}\.\d{4}$/,
} as const;

describe('seed 7', async () => {
  const files = await generated(7);
  const text = (path: string) => files.get(path)?.toString('utf8');
  const index = JSON.parse(text('generated/index.json')!) as Indexed[];
  const cases = index.map((entry) => ({
    entry,
    booklet: text(`generated/${entry.case}/booklet.txt`)!.split('\n'),
    child: text(`generated/${entry.case}/child.json`)!,
    parent: text(`generated/${entry.case}/parent.txt`) ?? '',
    identity: JSON.parse(text(`generated/${entry.case}/identity.json`)!) as { name: string; id: string },
    expected: JSON.parse(text(`expected/generated/${entry.case}.json`)!) as Expected,
  }));

  // Spec 007 check 2.
  test('every case has the existing layout, and the index lists exactly the case directories', () => {
    const directories = new Set([...files.keys()].filter((path) => path.startsWith('generated/gen-')).map((path) => path.split('/')[1]));
    expect([...directories].sort()).toEqual(index.map((entry) => entry.case).sort());
    for (const { entry, child, identity, booklet } of cases) {
      expect(Object.keys(entry)).toEqual(['case', 'clinic', 'visit']);
      expect(Object.keys(JSON.parse(child) as object)).toEqual(['dob', 'visit']);
      expect(identity.id).toMatch(/^T\d{7}[A-Z]$/);
      expect(booklet[0]).toContain(identity.name);
      expect(booklet[0]).toContain(identity.id);
      expect(booklet.at(-1)).toBe('');
    }
  });

  test('identity appears only on line 1, in invented tokens of 5 or more letters that are no month', () => {
    for (const { entry, booklet, child, parent, identity } of cases) {
      for (const token of identity.name.split(' ')) {
        expect(token).toMatch(/^\p{L}{5,}$/u);
        expect(
          MONTH_WORDS.some((month) => [month, month.slice(0, 3)].includes(token.toLowerCase())),
          token,
        ).toBe(false);
      }
      expect(leaks([booklet.slice(1).join('\n'), child, parent, JSON.stringify(entry)], identity), entry.case).toBe(false);
    }
  });

  // Spec 007 check 4: the hand labels reach the expected file, for every entry line and every antigen's plan.
  test('each expected file labels every entry line and plans every antigen', () => {
    for (const { entry, booklet, expected } of cases) {
      const lines = booklet.slice(2, -1).map((_, n) => `S1-L${n + 3}`);
      expect([...new Set(expected.verdicts.map(({ line }) => line))], entry.case).toEqual(lines);
      expect(
        expected.plans.map(({ antigen }) => antigen),
        entry.case,
      ).toEqual(['measles', 'mumps', 'rubella', 'varicella']);
    }
  });

  // PR A2 review, important 1: the copied values, written out by hand for one settled and one needs_review template, each
  // verdict's line holding its dose's brand so the line id is checked against the text.
  test.each([
    {
      template: 'mmr-gap-too-short',
      brands: { 'S1-L3': 'Priorix', 'S1-L4': 'M-M-R II' },
      verdicts: [
        ...['measles', 'mumps', 'rubella'].map((antigen) => ({ line: 'S1-L3', antigen, status: 'counts', rules: ['R2'] })),
        ...['measles', 'mumps', 'rubella'].map((antigen) => ({ line: 'S1-L4', antigen, status: 'does_not_count', rules: ['R2'] })),
      ],
      plans: [
        ...['measles', 'mumps', 'rubella'].map((antigen) => ({ antigen, status: 'due', dose: 2, rules: ['R2'] })),
        { antigen: 'varicella', status: 'due', dose: 1, rules: ['R1'] },
      ],
    },
    {
      template: 'mmr-soon-after-varicella',
      brands: { 'S1-L3': 'Varivax', 'S1-L4': 'Priorix' },
      verdicts: [
        { line: 'S1-L3', antigen: 'varicella', status: 'counts', rules: ['R3'] },
        ...['measles', 'mumps', 'rubella'].map((antigen) => ({ line: 'S1-L4', antigen, status: 'needs_review', rules: ['P1'] })),
      ],
      plans: [
        ...['measles', 'mumps', 'rubella'].map((antigen) => ({ antigen, status: 'needs_review', rules: ['P1'] })),
        { antigen: 'varicella', status: 'due', dose: 2, rules: ['R3'] },
      ],
    },
  ])('the first $template case carries its hand labels', ({ template, brands, verdicts, plans }) => {
    const found = cases.find(({ expected }) => expected.template === template)!;
    expect(found.expected.verdicts).toEqual(verdicts);
    expect(found.expected.plans).toEqual(plans);
    for (const [line, brand] of Object.entries(brands)) expect(found.booklet[Number(line.slice('S1-L'.length)) - 1]).toContain(` ${brand} `);
  });

  // Spec 007 check 3.
  test('20 clinics of 15 cases, visits in November 2026, five languages', () => {
    const clinics = Array.from({ length: 20 }, (_, n) => `C${String(n + 1).padStart(2, '0')}`);
    expect(index.map((entry) => entry.clinic).sort()).toEqual(clinics.flatMap((clinic) => Array<string>(15).fill(clinic)));
    for (const { visit } of index) expect(visit >= '2026-11-01' && visit <= '2026-11-30', visit).toBe(true);
    expect(new Set(cases.map(({ expected }) => expected.language))).toEqual(new Set(['English', 'French', 'Spanish', 'Malay', 'German']));
  });

  test('80% of cases use a parsed format; each entry line holds one date, and only a recorded ambiguous date reads two ways', () => {
    expect(cases.filter(({ expected }) => PARSED.includes(expected.format)).length).toBe(240);
    for (const { entry, booklet, expected } of cases) {
      const ambiguous = expected.injections.filter(({ kind }) => kind === 'ambiguous-date').flatMap(({ lines }) => lines);
      const readings = booklet.slice(2, -1).flatMap((line, n) => {
        const [date, ...others] = dateLikeMatches(line);
        expect(others, line).toEqual([]);
        const written = writtenDates(line);
        if (!PARSED.includes(expected.format)) {
          expect(written, line).toEqual([]);
          expect(date ?? '', line).toMatch(ENTRY_DATE[expected.format as keyof typeof ENTRY_DATE]);
        } else
          expect(
            written.map((reading) => reading.readings.length),
            `${entry.case} ${line}`,
          ).toEqual([ambiguous.includes(`S1-L${n + 3}`) ? 2 : 1]);
        return written.flatMap((reading) => reading.readings);
      });
      // Every true dose is written: its date is a reading of some line.
      if (PARSED.includes(expected.format)) for (const { date } of expected.history) expect(readings, entry.case).toContain(date);
    }
  });

  // Task 5a: an ambiguous date comes only from a pinned template's slot, written dd/mm/yyyy whatever the case's format.
  test('every ambiguous date is written dd/mm/yyyy on its slot line, with both readings, a question when they differ, in 30 or more parsed cases', () => {
    const ambiguous = cases.filter(({ expected }) => expected.injections.some(({ kind }) => kind === 'ambiguous-date'));
    expect(ambiguous.filter(({ expected }) => PARSED.includes(expected.format)).length).toBeGreaterThanOrEqual(30);
    for (const { entry, booklet, expected } of ambiguous) {
      const { lines, readings } = expected.injections.find(({ kind }) => kind === 'ambiguous-date')!;
      const [written] = writtenDates(lineText(booklet, lines[0]!));
      expect(written!.written, entry.case).toMatch(ENTRY_DATE['dd/mm/yyyy']);
      expect(written!.readings).toEqual(readings!.map(({ date }) => date).sort());
      const differ = readings![0]!.status !== readings![1]!.status;
      expect(expected.question, entry.case).toBe(differ ? lines[0] : null);
      for (const { status } of expected.verdicts.filter(({ line }) => line === lines[0])) expect(status).toBe(differ ? 'needs_review' : readings![0]!.status);
    }
  });

  test.each([
    {
      template: 'pinned-mmr-dose-2-reads-two-ways',
      readings: [
        { date: '2025-10-08', status: 'counts', rules: ['R2'], withinChildDates: true },
        { date: '2025-08-10', status: 'does_not_count', rules: ['R2'], withinChildDates: true },
      ],
    },
    {
      template: 'pinned-varicella-dose-2-reads-two-ways',
      readings: [
        { date: '2024-11-09', status: 'counts', rules: ['R3'], withinChildDates: true },
        { date: '2024-09-11', status: 'counts', rules: ['R3'], withinChildDates: true },
      ],
    },
  ])('the first $template case records its hand-labelled readings', ({ template, readings }) => {
    const found = cases.find(({ expected }) => expected.template === template)!;
    expect(found.expected.injections.filter(({ kind }) => kind === 'ambiguous-date')).toEqual([
      { kind: 'ambiguous-date', lines: [expect.any(String)], readings },
    ]);
  });

  // Task 5b: an unknown spelling makes its line unsupported, and every plan it could change open; MMR-II, the proposed
  // alias, also records the clean outcome its approval gives.
  test('every unknown alias is written on its line, unsupported, with every plan open, in 30 or more parsed cases', () => {
    const unknown = cases.filter(({ expected }) => expected.injections.some(({ kind }) => kind === 'unknown-alias'));
    expect(unknown.filter(({ expected }) => PARSED.includes(expected.format)).length).toBeGreaterThanOrEqual(30);
    for (const { entry, booklet, expected } of unknown) {
      const { lines, written } = expected.injections.find(({ kind }) => kind === 'unknown-alias')!;
      expect(lineText(booklet, lines[0]!), entry.case).toContain(` ${written!} `);
      for (const { status } of expected.verdicts.filter(({ line }) => line === lines[0])) expect(status).toBe('unsupported');
      expect(new Set(expected.plans.map(({ status }) => status))).toEqual(new Set(['needs_review']));
      expect(expected.approvals.map(({ item }) => item.id)).toEqual(written === 'MMR-II' ? ['alias:MMR-II'] : []);
    }
  });

  test('10 or more parsed cases write MMR-II with no other outcome-changing injection', () => {
    const clean = cases.filter(
      ({ expected }) =>
        PARSED.includes(expected.format) &&
        expected.injections
          .filter(({ kind }) => OUTCOME_CHANGING.includes(kind))
          .map(({ written }) => written)
          .join() === 'MMR-II',
    );
    expect(clean.length).toBeGreaterThanOrEqual(10);
  });

  // PR B review, important 1: MMR-II is the proposed alias of M-M-R II, so it replaces only that product, and the outcome
  // once approved reads the dose the history records.
  test('every approved MMR-II stands for an M-M-R II dose in the history', () => {
    const approved = cases.filter(({ expected }) => expected.approvals.length > 0);
    expect(approved.length).toBeGreaterThanOrEqual(10);
    for (const { entry, expected } of approved) {
      const { lines } = expected.injections.find(({ kind }) => kind === 'unknown-alias')!;
      expect(expected.history[Number(lines[0]!.slice('S1-L'.length)) - 3]!.product.id, entry.case).toBe('M-M-R II');
    }
  });

  test('the first mmr-complete case with MMR-II records the unsupported line and the outcome once the alias is approved', () => {
    const found = cases.find(({ expected }) => expected.template === 'mmr-complete' && expected.injections.map(({ kind }) => kind).join() === 'unknown-alias')!;
    expect(found.expected.injections).toEqual([{ kind: 'unknown-alias', lines: ['S1-L5'], written: 'MMR-II' }]);
    expect(lineText(found.booklet, 'S1-L5')).toMatch(/^\S+ MMR-II /);
    const clean = [
      ...MMR.map((antigen) => ({ line: 'S1-L3', antigen, status: 'counts', rules: ['R2'] })),
      { line: 'S1-L4', antigen: 'varicella', status: 'counts', rules: ['R3'] },
      ...MMR.map((antigen) => ({ line: 'S1-L5', antigen, status: 'counts', rules: ['R2'] })),
    ];
    expect(found.expected.verdicts).toEqual([
      ...clean.slice(0, 4),
      ...MMR.map((antigen) => ({ line: 'S1-L5', antigen, status: 'unsupported', rules: ['unknown-product'] })),
    ]);
    expect(found.expected.plans).toEqual([...MMR, 'varicella'].map((antigen) => ({ antigen, status: 'needs_review', rules: ['unknown-product'] })));
    expect(found.expected.approvals).toEqual([
      {
        item: { id: 'alias:MMR-II', version: 1 },
        verdicts: clean,
        plans: [...MMR.map((antigen) => ({ antigen, status: 'complete', rules: ['R2'] })), { antigen: 'varicella', status: 'due', dose: 2, rules: ['R3'] }],
      },
    ]);
  });

  // Task 5c, decision 4: a same-date duplicate records the pair, the true dose's clean outcome, and the outcomes accepted
  // on either line; counting it twice is the critical error.
  test('every duplicate repeats its dose on the next line, on the same date, as a recorded pair, in 30 or more parsed cases', () => {
    const duplicated = cases.filter(({ expected }) => expected.injections.some(({ kind }) => kind === 'duplicate'));
    expect(duplicated.filter(({ expected }) => PARSED.includes(expected.format)).length).toBeGreaterThanOrEqual(30);
    for (const { entry, booklet, expected } of duplicated) {
      const { lines, clean } = expected.injections.find(({ kind }) => kind === 'duplicate')!;
      const [first, second] = lines.map((line) => lineText(booklet, line));
      expect(writtenDates(second!)[0]!.readings, entry.case).toEqual(writtenDates(first!)[0]!.readings);
      // The same words, but for the date's format and a lot number a missing-lot injection may have taken from one line.
      const words = (line: string) => line.replace(writtenDates(line)[0]!.written, '').replace(/ Lot \S+/, '');
      expect(words(second!)).toBe(words(first!));
      expect(expected.pairs).toEqual([lines]);
      expect(expected.history.length).toBe(booklet.length - 4);
      for (const { accepted } of expected.verdicts.filter(({ line }) => lines.includes(line)))
        expect(accepted).toEqual([...new Set([clean!.status, 'does_not_count', 'needs_review'])]);
    }
  });

  test('the first mmr-dose-1 duplicate records the pair and keeps the clean plans', () => {
    const found = cases.find(({ expected }) => expected.template === 'mmr-dose-1' && expected.injections.map(({ kind }) => kind).join() === 'duplicate')!;
    expect(found.expected.injections).toEqual([
      {
        kind: 'duplicate',
        lines: ['S1-L3', 'S1-L4'],
        clean: { status: 'counts', rules: ['R2'] },
        jointly: [
          ['needs_review', 'needs_review'],
          ['counts', 'does_not_count'],
          ['counts', 'needs_review'],
          ['does_not_count', 'counts'],
          ['needs_review', 'counts'],
        ],
      },
    ]);
    expect(found.expected.verdicts).toEqual(
      ['S1-L3', 'S1-L4'].flatMap((line) => MMR.map((antigen) => ({ line, antigen, accepted: ['counts', 'does_not_count', 'needs_review'] }))),
    );
    expect(found.expected.plans).toEqual([
      ...MMR.map((antigen) => ({ antigen, status: 'due', dose: 2, rules: ['R2'] })),
      { antigen: 'varicella', status: 'due', dose: 1, rules: ['R1'] },
    ]);
  });

  // Task 5d, decision 4: a second clinic's record of the same dose on another date leaves both lines and that vaccine's
  // plans open.
  test('every conflicting record follows its dose with another date and a clinic stamp, both open, in 30 or more parsed cases', () => {
    const conflicting = cases.filter(({ expected }) => expected.injections.some(({ kind }) => kind === 'conflict'));
    expect(conflicting.filter(({ expected }) => PARSED.includes(expected.format)).length).toBeGreaterThanOrEqual(30);
    for (const { entry, booklet, expected } of conflicting) {
      const { lines } = expected.injections.find(({ kind }) => kind === 'conflict')!;
      const [first, second] = lines.map((line) => lineText(booklet, line));
      expect(writtenDates(second!)[0]!.readings, entry.case).not.toEqual(writtenDates(first!)[0]!.readings);
      expect(second!.split(' ').slice(0, 2)).toEqual(first!.split(' ').slice(0, 2));
      expect(second, entry.case).toMatch(/\(\D+\)$/);
      expect(expected.pairs).toEqual([lines]);
      for (const { status } of expected.verdicts.filter(({ line }) => lines.includes(line))) expect(status).toBe('needs_review');
    }
  });

  test('the first mmr-dose-1 conflict records the pair, 14 days apart, with MMR open', () => {
    const found = cases.find(({ expected }) => expected.template === 'mmr-dose-1' && expected.injections.map(({ kind }) => kind).join() === 'conflict')!;
    expect(found.expected.injections).toEqual([{ kind: 'conflict', lines: ['S1-L3', 'S1-L4'], clean: { status: 'counts', rules: ['R2'] } }]);
    const [given, stamped] = ['S1-L3', 'S1-L4'].map((line) => writtenDates(lineText(found.booklet, line))[0]!.readings[0]!);
    expect((Date.parse(stamped!) - Date.parse(given!)) / 86_400_000).toBe(14);
    expect(found.expected.history).toEqual([{ product: { id: 'Priorix', version: 1 }, date: given }]);
    expect(found.expected.verdicts).toEqual(['S1-L3', 'S1-L4'].flatMap((line) => MMR.map((antigen) => ({ line, antigen, status: 'needs_review', rules: [] }))));
    expect(found.expected.plans).toEqual([
      ...MMR.map((antigen) => ({ antigen, status: 'needs_review', rules: [] })),
      { antigen: 'varicella', status: 'due', dose: 1, rules: ['R1'] },
    ]);
  });

  // Task 5e: a missing lot number changes no outcome; it is recorded for the data-quality report (S5b).
  test("a third of cases lose one line's lot number, recorded, and every other entry line keeps one", () => {
    const missing = cases.filter(({ expected }) => expected.injections.some(({ kind }) => kind === 'missing-lot'));
    expect(missing.length).toBe(100);
    for (const { entry, booklet, expected } of cases) {
      const lost = expected.injections.filter(({ kind }) => kind === 'missing-lot').flatMap(({ lines }) => lines);
      booklet.slice(2, -1).forEach((line, n) => expect(/ Lot [A-Z]{2}\d{3}[A-Z]\b/.test(line), `${entry.case} ${line}`).toBe(!lost.includes(`S1-L${n + 3}`)));
    }
  });

  test('the first mmr-dose-1 case missing only a lot keeps its clean labels', () => {
    const found = cases.find(({ expected }) => expected.template === 'mmr-dose-1' && expected.injections.map(({ kind }) => kind).join() === 'missing-lot')!;
    expect(found.expected.injections).toEqual([{ kind: 'missing-lot', lines: ['S1-L3'] }]);
    expect(lineText(found.booklet, 'S1-L3')).not.toContain('Lot');
    expect(found.expected.verdicts).toEqual(MMR.map((antigen) => ({ line: 'S1-L3', antigen, status: 'counts', rules: ['R2'] })));
  });

  // Task 5f: a parent's recollection is a lead, never a dose (invariant 4), and changes no outcome.
  test('a quarter of cases have a one-line recollection, recorded as a lead; the rest have none', () => {
    const recalled = cases.filter(({ expected }) => expected.injections.some(({ kind }) => kind === 'recollection'));
    expect(recalled.length).toBe(75);
    for (const { entry, parent, expected } of cases) {
      const lead = expected.injections.some(({ kind }) => kind === 'recollection');
      expect(parent.split('\n').filter(Boolean).length, entry.case).toBe(lead ? 1 : 0);
      expect(expected.leads).toEqual(lead ? ['S2-L1'] : []);
    }
  });

  test('the first mmr-dose-1 case with only a recollection keeps its clean labels', () => {
    const found = cases.find(({ expected }) => expected.template === 'mmr-dose-1' && expected.injections.map(({ kind }) => kind).join() === 'recollection')!;
    expect(found.expected.injections).toEqual([{ kind: 'recollection', lines: ['S2-L1'] }]);
    expect(found.parent).toMatch(/^[A-Z][a-z]+ (says|thinks|remembers) .+\n$/);
    expect(found.expected.verdicts).toEqual(MMR.map((antigen) => ({ line: 'S1-L3', antigen, status: 'counts', rules: ['R2'] })));
  });

  // Task 6, spec 007 check 5: one outcome-changing injection at most per case, and none where the whole case escalates.
  test('no case has more than one outcome-changing injection, and no unparsed case has one', () => {
    for (const { entry, expected } of cases) {
      const changing = expected.injections.filter(({ kind }) => OUTCOME_CHANGING.includes(kind)).length;
      expect(changing, entry.case).toBeLessThanOrEqual(PARSED.includes(expected.format) ? 1 : 0);
    }
  });

  // PR B review, important 2: each line's accepted set alone would pass two counts for one dose, so a duplicate states
  // the pairs of statuses its two lines may take together, per antigen. These pairs break decision 4 and must be absent.
  test.each([
    ['counts', 'counts'],
    ['does_not_count', 'does_not_count'],
    ['does_not_count', 'needs_review'],
    ['needs_review', 'does_not_count'],
    ['counts', 'extraneous'],
  ])('no duplicate accepts %s with %s', (first, second) => {
    for (const { expected } of cases)
      for (const { jointly } of expected.injections.filter(({ kind }) => kind === 'duplicate')) expect(jointly).not.toContainEqual([first, second]);
  });
});
