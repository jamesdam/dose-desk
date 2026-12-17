import { mkdir, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { ALIASES, PRODUCTS } from '../src/knowledge/products.ts';
import type { Antigen, IsoDate } from '../src/types.ts';
import { stream } from './random.ts';
import { TEMPLATES, type Template } from './templates.ts';

const CLINICS = 20;
const CASES_PER_CLINIC = 15;

// Every tenth case in each unparsed format, so 80% are parsed by allocation, not by luck (spec 007 check 3).
const FORMAT_CYCLE = [
  'dd/mm/yyyy',
  'd Mon yyyy',
  'dd/mm/yyyy',
  'd Mon yyyy',
  'yyyy-mm-dd',
  'dd/mm/yyyy',
  'd Mon yyyy',
  'dd/mm/yyyy',
  'd Mon yyyy',
  'dd.mm.yyyy',
] as const;
type Format = (typeof FORMAT_CYCLE)[number];

// Hand tables, never Intl, so no locale data can change a byte. A vaccine's label is decoration: the brand names the product.
const LANGUAGES = {
  English: { name: 'Name', record: 'Immunisation record', mmr: 'MMR', varicella: 'Varicella' },
  French: { name: 'Nom', record: 'Carnet de vaccination', mmr: 'ROR', varicella: 'Varicelle' },
  Spanish: { name: 'Nombre', record: 'Cartilla de vacunación', mmr: 'SRP', varicella: 'Varicela' },
  Malay: { name: 'Nama', record: 'Rekod imunisasi', mmr: 'MMR', varicella: 'Cacar air' },
  German: { name: 'Name', record: 'Impfpass', mmr: 'MMR', varicella: 'Varizellen' },
} as const;
type Language = keyof typeof LANGUAGES;
const LANGUAGE_CYCLE = Object.keys(LANGUAGES) as Language[];

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
const MONTH_WORDS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
// Invented syllables, never lists of real names; two of them make a token of 6 letters, over the 5 the leak test needs.
const SYLLABLES = ['zan', 'kor', 'vel', 'thu', 'qua', 'jex', 'dro', 'fen', 'yut', 'nok', 'wim', 'tov', 'rhu', 'bex', 'sor', 'pim'];
const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ';

type Random = ReturnType<typeof stream>;

const json = (value: unknown) => `${JSON.stringify(value, null, 2)}\n`;
const squeezed = (text: string) => text.toLowerCase().replace(/[^\p{L}\p{N}]/gu, '');

function addDays(date: IsoDate, days: number): IsoDate {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * 86_400_000).toISOString().slice(0, 10);
}

function written(date: IsoDate, format: Format): string {
  const [year, month, day] = date.split('-') as [string, string, string];
  if (format === 'dd/mm/yyyy') return `${day}/${month}/${year}`;
  if (format === 'd Mon yyyy') return `${Number(day)} ${MONTHS[Number(month) - 1]} ${year}`;
  if (format === 'dd.mm.yyyy') return `${day}.${month}.${year}`;
  return date;
}

/** A numeric date with one reading: its day can't be a month, or both orders give the same date (F1). */
const oneReading = (date: IsoDate) => Number(date.slice(8)) > 12 || date.slice(8) === date.slice(5, 7);

const placed = (template: Template, visit: IsoDate) => {
  const dob = addDays(visit, -template.visitAge);
  return { dob, doses: template.doses.map((dose) => ({ alias: ALIASES[dose.alias], date: addDays(dob, dose.age), label: dose.label })) };
};

/** The November visits that write every dose date with one reading, so no ambiguity enters uninjected. */
function safeVisits(template: Template): IsoDate[] {
  const visits = Array.from({ length: 30 }, (_, day) => `2026-11-${String(day + 1).padStart(2, '0')}`);
  const safe = visits.filter((visit) => placed(template, visit).doses.every((dose) => oneReading(dose.date)));
  if (safe.length === 0) throw new Error(`Template ${template.id} has no November visit whose dates have one reading`);
  return safe;
}

const token = (random: Random) => {
  const letters = random.pick(SYLLABLES) + random.pick(SYLLABLES);
  return letters[0]!.toUpperCase() + letters.slice(1);
};

/** Redraws until no name token or the ID is a month or occurs in the case's text outside line 1, as the leak scan reads it. */
function identity(random: Random, rest: string) {
  for (;;) {
    const name = `${token(random)} ${token(random)}`;
    const id = `T${String(random.below(10_000_000)).padStart(7, '0')}${random.pick([...LETTERS])}`;
    const values = [...name.toLowerCase().split(' '), id.toLowerCase()];
    if (!values.some((value) => MONTH_WORDS.includes(value) || squeezed(rest).includes(value))) return { name, id };
  }
}

const lot = (random: Random) =>
  `${random.pick([...LETTERS])}${random.pick([...LETTERS])}${String(random.below(1000)).padStart(3, '0')}${random.pick([...LETTERS])}`;

/** The output directories that already hold something: the generator deletes nothing, so it writes only into empty ones. */
async function heldDirectories(out: string): Promise<string[]> {
  const dirs = [join(out, 'generated'), join(out, 'expected', 'generated')];
  const held = await Promise.all(
    dirs.map((dir) =>
      readdir(dir).then(
        (entries) => entries.length > 0,
        (error: NodeJS.ErrnoException) => {
          if (error.code === 'ENOENT') return false;
          throw error;
        },
      ),
    ),
  );
  return dirs.filter((_, n) => held[n]);
}

export async function generate(seed: number, out: string): Promise<void> {
  // Clinic, format and language are fixed allocations over the case index; the stream only shuffles them.
  const allocation = stream(seed, 'allocation').shuffle(
    Array.from({ length: CLINICS * CASES_PER_CLINIC }, (_, index) => ({
      clinic: `C${String(Math.floor(index / CASES_PER_CLINIC) + 1).padStart(2, '0')}`,
      format: FORMAT_CYCLE[index % FORMAT_CYCLE.length]!,
      language: LANGUAGE_CYCLE[Math.floor(index / FORMAT_CYCLE.length) % LANGUAGE_CYCLE.length]!,
    })),
  );
  const held = await heldDirectories(out);
  if (held.length > 0) throw new Error(`Refusing to write anything. Not empty, so remove it first: ${held.join(', ')}`);
  await mkdir(join(out, 'generated'), { recursive: true });
  await mkdir(join(out, 'expected', 'generated'), { recursive: true });

  const index = [];
  for (const [number, { clinic, format, language }] of allocation.entries()) {
    const random = stream(seed, String(number));
    const template = random.pick(TEMPLATES);
    const visit = random.pick(safeVisits(template));
    const { dob, doses } = placed(template, visit);
    const labels = LANGUAGES[language];
    const entries = doses.map(({ alias, date }) => {
      const antigens: readonly Antigen[] = PRODUCTS[alias.product.id].antigens;
      const label = antigens.includes('measles') ? labels.mmr : labels.varicella;
      return `${label} ${alias.text} ${written(date, format)} Lot ${lot(random)}`;
    });
    const entry = { case: `gen-${String(number + 1).padStart(3, '0')}`, clinic, visit };
    const child = json({ dob, visit });
    const rest = [labels.record, ...entries].join('\n');
    const { name, id } = identity(random, [rest, child, JSON.stringify(entry)].join('\n'));
    const caseDir = join(out, 'generated', entry.case);
    await mkdir(caseDir, { recursive: true });
    await Promise.all([
      writeFile(join(caseDir, 'booklet.txt'), `${labels.name}: ${name}  ID: ${id}\n${rest}\n`),
      writeFile(join(caseDir, 'child.json'), child),
      writeFile(join(caseDir, 'identity.json'), json({ name, id })),
      writeFile(
        join(out, 'expected', 'generated', `${entry.case}.json`),
        json({
          template: template.id,
          format,
          language,
          history: doses.map(({ alias, date }) => ({ product: alias.product, date })),
          // Copied from the template's hand labels: the generator runs no rule (decision 1).
          verdicts: doses.flatMap(({ alias, label }, n) =>
            PRODUCTS[alias.product.id].antigens.map((antigen) => ({ line: `S1-L${n + 3}`, antigen, status: label.status, rules: label.rules })),
          ),
          plans: (['measles', 'mumps', 'rubella', 'varicella'] as const).map((antigen) => ({
            antigen,
            ...(antigen === 'varicella' ? template.plans.varicella : template.plans.mmr),
          })),
        }),
      ),
    ]);
    index.push(entry);
  }
  await writeFile(join(out, 'generated', 'index.json'), json(index));
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const { values } = parseArgs({ options: { seed: { type: 'string' }, out: { type: 'string' } } });
  if (!values.seed || !/^\d+$/.test(values.seed) || !values.out)
    throw new Error(
      'Usage: pnpm generate --seed <n> --out <dir>, where <dir>/generated/ and <dir>/expected/generated/ are absent or empty: remove them first, since nothing is deleted or overwritten.',
    );
  await generate(Number(values.seed), values.out);
}
