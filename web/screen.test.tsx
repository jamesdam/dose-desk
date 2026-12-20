// @vitest-environment happy-dom
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { cleanup, render, within } from '@testing-library/react';
import { afterEach, expect, test, vi } from 'vitest';
import { settingsFrom } from '../src/agent/model.ts';
import { inCase } from '../src/run.ts';
import { bookletLines } from '../src/data/booklet.ts';
import { readChild } from '../src/data/child.ts';
import { writtenDates } from '../src/data/dates.ts';
import { answerFrom, decide } from '../src/decide/inputs.ts';
import { readEntry } from '../src/decide/verify.ts';
import { POLICIES } from '../src/knowledge/policies.ts';
import { casePayload } from '../src/server/api.ts';
import type { ApprovalRecord, Because, CasePayload, KnowledgeRef, PlanBecause, ReadEntry } from '../src/types.ts';
import { shown } from './format.ts';
import { Screen } from './screen.tsx';
import { day, expected, expectEveryFactAtItsPath, isDate, LABEL, valueAt } from '../test/screen-paths.ts';

afterEach(cleanup);

/** A demo case's payload, as the API serves it, under the answers and approval records given. */
async function payloadOf(caseId: string, answers: readonly string[] = [], approvals: readonly ApprovalRecord[] = []): Promise<CasePayload> {
  const runs = await mkdtemp(join(tmpdir(), 'runs-'));
  return casePayload(`data/cases/${caseId}`, { answers: answers.map(answerFrom), approvals }, { settings: settingsFrom({}), runs, recordingsOf: inCase });
}

const P5: ApprovalRecord = {
  item: { id: 'P5', version: 1 },
  role: 'medical lead',
  basis: 'Synthetic sign-off for the test',
  date: '2026-12-16',
  simulated: true,
};

const SCREENS: readonly (readonly [string, readonly string[], readonly ApprovalRecord[]])[] = [
  ['routine-01', [], []],
  ['hard-01', [], []],
  ['hard-01', ['S1-L4=2025-03-04'], []],
  ['hard-01', ['S1-L4=2025-03-04'], [P5]],
  ['hard-01', ['S1-L4=2025-04-03'], []],
  ['hard-01', ["S1-L4=I don't know"], []],
  ['lead-01', [], []],
];

// Review B-F2: the eight labels are exactly DESIGN.md's icon and word.
test('each status shows its DESIGN.md icon and word', () => {
  for (const [status, label] of Object.entries(LABEL)) expect(shown(status), status).toBe(label);
});

// Spec 006 check 4 (invariant 2): every date-shaped text and every status word on screen sits in an element naming the
// payload path it came from, and that element shows exactly that value as the test expects it.
test.each(SCREENS)('%s %j %j: every date and status on screen is a payload value at a named path', async (caseId, answers, approvals) => {
  const payload = await payloadOf(caseId, answers, approvals);
  const { container } = render(<Screen caseId={caseId} payload={payload} />);
  expectEveryFactAtItsPath(container, payload);
});

type Assessed = Extract<CasePayload['assessment'], { kind: 'assessed' }>;
const assessed = (payload: CasePayload) => payload.assessment as Assessed;

/** Review D-F3: a settled line's answer, from the first verdict on that line whose trace names it. */
const confirmedOf = (verdicts: Assessed['verdicts'], line: string) =>
  verdicts.flatMap(({ because }, at) => (because.answers ?? []).flatMap((answer, a) => (answer.line === line ? [{ ...answer, at, a }] : []))).slice(0, 1);

/** Each table's cells as the payload says they read, by line and antigen, independent of the screen's own paths. */
function expectedTables({ assessment, dueRelations }: CasePayload) {
  const { entries, verdicts, plan } = assessment as Assessed;
  return {
    entries: entries.map((entry) => [
      entry.line,
      'product' in entry ? entry.product.id : entry.policy.id,
      entry.readings.map(day).join(' or ') +
        confirmedOf(verdicts, entry.line)
          .map(({ reading }) => ` Confirmed ${day(reading)}`)
          .join(''),
      [
        ...('status' in entry ? [LABEL[entry.status]] : []),
        ...verdicts.filter((verdict) => verdict.line === entry.line).map((verdict) => `${verdict.antigen} ${LABEL[verdict.status]}`),
      ].join('|'),
    ]),
    plan: plan.map((row) => [
      row.antigen,
      LABEL[row.status],
      'dose' in row ? `Dose ${row.dose}` : '',
      'earliest' in row ? day(row.earliest) + (dueRelations.find(({ antigen }) => antigen === row.antigen)?.relation ?? '') : '',
      ('vaccines' in row ? row.vaccines.join(', ') : '') +
        // A row names its flags; their wording is shown once, under the table.
        ('flags' in row ? row.flags.map(({ id, version }) => `Flag: ${id} v${version}`).join('') : ''),
    ]),
  };
}

/**
 * A cell as its row reads: a trace's summary, not the trace it opens to. The two sentences the screen adds to a plan row
 * (R6's explanation and the proposed-rule line) are read apart, by `explanations`, against fixture expectations.
 */
const summarized = (element: Element) => {
  if (element.querySelector('summary')) return element.querySelector('summary')!.textContent;
  const copy = element.cloneNode(true) as Element;
  copy.querySelectorAll('.also, .proposed').forEach((added) => added.remove());
  return copy.textContent;
};

/** Per plan row, the sentences the screen added: R6's explanation and the proposed-rule line. */
const explanations = (container: HTMLElement) =>
  [...container.querySelectorAll('table')]
    .filter((element) => element.querySelector('caption')?.textContent === 'Catch-up plan')
    .flatMap((element) => [...element.querySelectorAll('tbody tr')])
    .map((row) => ({
      also: [...row.querySelectorAll('.also')].map((added) => added.textContent!.trim()),
      proposed: [...row.querySelectorAll('.proposed')].map((added) => added.textContent!.trim()),
    }));

// Explicit fixture expectations (spec 013 checks 3 and 14), written out, not derived from the payload: on lead-01 and on
// hard-01 answered 4 March, the three MMR rows carry R6's explanation (varicella is the dose 1); on hard-01 answered 4 March
// with P5 unapproved they also carry the P5 line, dated 1 April.
const ALSO = 'If MMRV is chosen, it also gives varicella dose 1.';
const P5_LINE = (date: string) => `${date} is the earliest date that works under both readings of proposed rule P5. P5 is awaiting approval.`;
const MMR_ROWS = ['measles', 'mumps', 'rubella'];
const expectedExplanations = (caseId: string, answers: readonly string[], approvals: readonly ApprovalRecord[]) => {
  const mmr = caseId === 'lead-01' || answers.includes('S1-L4=2025-03-04');
  const p5 = caseId === 'hard-01' && answers.includes('S1-L4=2025-03-04') && approvals.length === 0;
  return ['measles', 'mumps', 'rubella', 'varicella'].map((antigen) => ({
    also: mmr && MMR_ROWS.includes(antigen) ? [ALSO] : [],
    proposed: p5 && MMR_ROWS.includes(antigen) ? [P5_LINE('1 Apr 2025')] : [],
  }));
};

/** What a mutation may change in those sentences: varicella, the dose 1, no longer due ends R6's explanation; a new date shows in the P5 line. */
function afterMutation(baseline: ReturnType<typeof expectedExplanations>, path: string) {
  const row = /^assessment\.plan\.(\d)\.(status|earliest)$/.exec(path);
  if (!row) return baseline;
  const at = Number(row[1]);
  return baseline.map((explained, index) => {
    if (row[2] === 'status' && at === 3) return { ...explained, also: [] };
    if (row[2] === 'earliest' && at === index && explained.proposed.length > 0) return { ...explained, proposed: [P5_LINE('31 Dec 1999')] };
    return explained;
  });
}

/** Each table's cells as shown; a status cell lists its labels one per line. */
const shownTables = (container: HTMLElement) => {
  const table = (name: string) =>
    [...container.querySelectorAll('table')]
      .filter((element) => element.querySelector('caption')?.textContent === name)
      .flatMap((element) => [...element.querySelectorAll('tbody tr')])
      .map((row) =>
        [...row.querySelectorAll('th, td')].map((cell) =>
          cell.querySelector(':scope > ul') ? [...cell.querySelectorAll(':scope > ul > li')].map(summarized).join('|') : summarized(cell),
        ),
      );
  return { entries: table('Doses on the record'), plan: table('Catch-up plan') };
};

// Check 6: each row's trace, as the payload says it reads, in screen order: the verdicts by entry, then the plan.
const ref = ({ id, version }: KnowledgeRef) => `${id} v${version}`;
const CHILD = { dob: "Child's date of birth", visit: 'Visit date' };

function expectedTraces({ assessment, knowledge, approvals, child }: CasePayload) {
  const { entries, verdicts, plan } = assessment as Assessed;
  const item = (key: KnowledgeRef) => knowledge.find((cited) => cited.key.id === key.id && cited.key.version === key.version)!;
  const rules = (because: Because | PlanBecause) => [
    'From the rules',
    ...because.rules.map((rule) => {
      const cited = item(rule);
      const pinned = approvals.some(({ item }) => item.id === rule.id && item.version === rule.version);
      const note = 'approval' in cited ? cited.approval.basis : 'silence' in cited ? cited.silence : 'source' in cited ? cited.source : '';
      return `${ref(rule)} ${!('status' in cited) ? 'policy' : cited.status === 'proposed' && !pinned ? 'Proposed, not yet approved' : cited.status}: ${note}`;
    }),
    ...(because.answers ?? []).map((answer) => `Answer: ${answer.line} is ${day(answer.reading)}`),
    ...(because.approvals ?? []).map((approved) => {
      const record = approvals.find(({ item }) => item.id === approved.id && item.version === approved.version)!;
      return `${ref(record.item)}: ${record.role}, ${day(record.date)}. Simulated approval`;
    }),
  ];
  return [
    ...entries.flatMap((entry) =>
      verdicts
        .filter((verdict) => verdict.line === entry.line)
        .map(({ because, ...verdict }) => [
          'From the record',
          ...because.lines,
          ...(because.travel ?? []).map((line) => `Travel: ${line}`),
          ...(verdict.status === 'needs_review' ? verdict.alternatives : []).map(
            ({ reading, outcomes, intervals }) =>
              `${expected(reading)}: ${outcomes.map((outcome) => LABEL[outcome]).join(', ')}` +
              `${intervals.map(({ days, from }) => `, ${days} days from ${from}`).join('')}. Rules: ${because.rules.map(ref).join(', ')}`,
          ),
          `${because.alias.id.replace(/^alias:/, '')} is read as ${(entry as ReadEntry).antigens.join(', ')}`,
          ...(because.child ?? []).map((field) => `${CHILD[field]}: ${day(child[field])}`),
          ...rules(because),
        ]),
    ),
    ...plan.map(({ because }) => [
      'From the record',
      ...because.lines,
      ...because.child.map((field) => `${CHILD[field]}: ${day(child[field])}`),
      ...rules(because),
    ]),
  ];
}

const shownTraces = (container: HTMLElement) =>
  [...container.querySelectorAll('details')].map((trace) => [...trace.querySelectorAll('h4, .chips > li')].map((chip) => chip.textContent));

/** The Evidence region and the Steps list, apart from the question form. */
const outside = (container: HTMLElement) => [
  within(container).getByRole('region', { name: 'Evidence' }).textContent,
  within(container).getByRole('region', { name: 'Steps' }).querySelector('ol')?.textContent,
];

// Check 8: the question as the payload words it, its answers in its order, dates written by the test.
const expectedQuestion = ({ assessment }: CasePayload) => {
  const { question } = assessment as Assessed;
  return question ? [question.text, ...question.answers.map(expected)] : [];
};
// Check 9: the limits list as the payload says it reads.
const expectedLimits = ({ assessment }: CasePayload) => {
  const { entries, leads = [], proposedLinks = [], awaitingApproval = [] } = assessment as Assessed;
  return [
    ...entries.flatMap((entry) =>
      'status' in entry
        ? [
            `${entry.line}: ${LABEL[entry.status]}, under ${ref(entry.policy)}.` +
              (entry.awaitingApproval ? ` ${ref(entry.awaitingApproval)}: Proposed, not yet approved` : ''),
          ]
        : [],
    ),
    ...leads.map((line) => `${line}: Lead, not a dose`),
    ...proposedLinks.map(([first, second]) => `${first} and ${second}: Possible same dose. A person confirms.`),
    ...awaitingApproval.map((item) => `${ref(item)}: Proposed, not yet approved`),
  ];
};
const shownLimits = (container: HTMLElement) =>
  [...(within(container).queryByRole('list', { name: 'Limits of this assessment' })?.querySelectorAll(':scope > li') ?? [])].map((item) => item.textContent);

// The answers as the question words them: what each does, shown beside it, is checked with the verdicts' own alternatives.
const shownQuestion = (container: HTMLElement) => {
  const fieldset = container.querySelector('fieldset');
  const worded = (label: Element) =>
    [...label.childNodes]
      .filter((node) => !(node instanceof Element && node.className === 'effect'))
      .map((node) => node.textContent)
      .join('')
      .trim();
  return fieldset ? [fieldset.querySelector('legend')!.textContent, ...[...fieldset.querySelectorAll('label')].map(worded)] : [];
};

type Cell = { table: 'entries' | 'plan'; row: number; column: number };

/** Every date and status the tables and traces show, with the cell or trace it belongs to, so each can be changed alone. */
function targets(payload: CasePayload) {
  const { entries, verdicts, plan } = assessed(payload);
  const traceOf = entries.flatMap((entry) => verdicts.flatMap((verdict, at) => (verdict.line === entry.line ? [at] : [])));
  const answers = (path: string, because: Because | PlanBecause, trace: number) =>
    (because.answers ?? []).map((_, at) => ({ path: `${path}.because.answers.${at}.reading`, traces: [trace] }));
  // The answer a row shows as confirmed also changes its "Date as read" cell.
  const confirmedCells = entries.flatMap((entry, row) =>
    confirmedOf(verdicts, entry.line).map(({ at, a }) => ({
      path: `assessment.verdicts.${at}.because.answers.${a}.reading`,
      traces: [traceOf.indexOf(at)],
      table: 'entries' as const,
      row,
      column: 2,
    })),
  );
  const confirming = new Set(confirmedCells.map(({ path }) => path));
  // An approval record's date shows in the trace of every row that relied on it.
  const rows = [...traceOf.map((at) => verdicts[at]!.because), ...plan.map((row) => row.because)];
  const approvalDates = payload.approvals.map(({ item }, at) => ({
    path: `approvals.${at}.date`,
    traces: rows.flatMap((because, trace) => (because.approvals?.some(({ id, version }) => id === item.id && version === item.version) ? [trace] : [])),
  }));
  return [
    ...verdicts.flatMap((verdict, at) => {
      const trace = traceOf.indexOf(at);
      const path = `assessment.verdicts.${at}`;
      return [
        ...(verdict.status === 'needs_review' ? verdict.alternatives : []).flatMap((alternative, a) => [
          { path: `${path}.alternatives.${a}.reading`, traces: [trace] },
          ...alternative.outcomes.map((_, o) => ({ path: `${path}.alternatives.${a}.outcomes.${o}`, traces: [trace] })),
        ]),
        ...answers(path, verdict.because, trace).filter((target) => !confirming.has(target.path)),
      ];
    }),
    ...confirmedCells,
    ...plan.flatMap((row, at) => answers(`assessment.plan.${at}`, row.because, verdicts.length + at)),
    ...approvalDates,
    ...(assessed(payload).question?.answers ?? []).flatMap((answer, at) =>
      isDate(answer) ? [{ path: `assessment.question.answers.${at}`, question: true }] : [],
    ),
    ...entries.flatMap((entry, row) =>
      entry.readings.map((_, at) => ({ path: `assessment.entries.${row}.readings.${at}`, table: 'entries' as const, row, column: 2 })),
    ),
    ...verdicts.map((verdict, at) => ({
      path: `assessment.verdicts.${at}.status`,
      table: 'entries' as const,
      row: entries.findIndex((entry) => entry.line === verdict.line),
      column: 3,
    })),
    ...plan.flatMap((row, at) => [
      { path: `assessment.plan.${at}.status`, table: 'plan' as const, row: at, column: 1 },
      ...('earliest' in row ? [{ path: `assessment.plan.${at}.earliest`, table: 'plan' as const, row: at, column: 3 }] : []),
    ]),
  ];
}

// Check 4: the tables and traces read as the payload says, by line and antigen; changing any one date or status changes
// that cell or trace, as the test expects it, and nothing else.
test.each(SCREENS)(
  '%s %j %j: each cell and trace reads from the payload, and changing one date or status changes only its own',
  async (caseId, answers, approvals) => {
    const payload = await payloadOf(caseId, answers, approvals);
    const { container, rerender } = render(<Screen caseId={caseId} payload={payload} />);
    const before = shownTables(container);
    expect(before).toEqual(expectedTables(payload));
    const baseline = expectedExplanations(caseId, answers, approvals);
    if (before.plan.length > 0) expect(explanations(container), 'the sentences added to the plan').toEqual(baseline.slice(0, before.plan.length));
    const traces = shownTraces(container);
    expect(traces).toEqual(expectedTraces(payload));
    const around = outside(container);
    const asked = shownQuestion(container);
    expect(asked).toEqual(expectedQuestion(payload));
    const limits = shownLimits(container);
    expect(limits).toEqual(expectedLimits(payload));
    for (const target of targets(payload)) {
      const { path } = target;
      const value = valueAt(payload, path) as string;
      const changed = isDate(value)
        ? '1999-12-31'
        : value === 'counts'
          ? 'does_not_count'
          : value === 'due'
            ? 'complete'
            : value === 'complete'
              ? 'due'
              : 'counts';
      const mutated = structuredClone(payload);
      const keys = path.split('.');
      (valueAt(mutated, keys.slice(0, -1).join('.')) as Record<string, unknown>)[keys.at(-1)!] = changed;
      rerender(<Screen caseId={caseId} payload={mutated} />);
      const after = shownTables(container);
      expect(after, path).toEqual(expectedTables(mutated));
      expect(shownTraces(container), path).toEqual(expectedTraces(mutated));
      expect(outside(container), path).toEqual(around);
      expect(shownQuestion(container), path).toEqual(expectedQuestion(mutated));
      expect(shownLimits(container), path).toEqual(limits);
      if (before.plan.length > 0) expect(explanations(container), path).toEqual(afterMutation(baseline, path).slice(0, before.plan.length));
      if ('question' in target) {
        expect(after, path).toEqual(before);
        expect(shownTraces(container), path).toEqual(traces);
        expect(shownQuestion(container), path).not.toEqual(asked);
        continue;
      }
      expect(shownQuestion(container), path).toEqual(asked);
      if ('traces' in target) {
        expect(target.traces.length, path).toBeGreaterThan(0);
        for (const at of target.traces) expect(shownTraces(container)[at], path).not.toEqual(traces[at]);
        expect(
          shownTraces(container).filter((_, at) => !target.traces.includes(at)),
          path,
        ).toEqual(traces.filter((_, at) => !target.traces.includes(at)));
        if (!('table' in target)) {
          expect(after, path).toEqual(before);
          continue;
        }
      }
      // Every target left here names the one table cell it shows in.
      const { table, row, column } = target as Cell;
      expect(after[table][row]![column], path).not.toBe(before[table][row]![column]);
      const others = (tables: typeof before) => ({
        ...tables,
        [table]: tables[table].map((cells, at) => (at === row ? cells.filter((_, c) => c !== column) : cells)),
      });
      expect(others(after), path).toEqual(others(before));
    }
    rerender(<Screen caseId={caseId} payload={payload} />);
  },
);

// Check 5: three labelled regions, the limits strip, and the Steps region holding only what the assessment holds.
test('hard-01 shows Evidence, Steps and Assessment, the limits strip, its entries, the date that splits and the question', async () => {
  const payload = await payloadOf('hard-01');
  const screen = render(<Screen caseId="hard-01" payload={payload} />);
  for (const name of ['Evidence', 'Steps', 'Assessment']) expect(screen.getByRole('region', { name })).toBeTruthy();
  expect(screen.getByText('Draft for a nurse to check. MMR and varicella only. No contraindication screening.')).toBeTruthy();
  const steps = screen.getByRole('region', { name: 'Steps' });
  expect(steps.textContent).toContain('S1-L3, S1-L4');
  expect(steps.textContent).toContain('The date on S1-L4');
  expect(steps.querySelector('[data-path="assessment.question.text"]')).not.toBeNull();
});

// Spec 008 check 8: a link dimension is labelled as a possible same dose, naming both lines.
test('a verdict split by a link shows it as a possible same dose of its two lines', async () => {
  const payload = await payloadOf('hard-01');
  const assessment = assessed(payload);
  const linked: CasePayload = {
    ...payload,
    assessment: {
      ...assessment,
      verdicts: assessment.verdicts.map((verdict) => ('splitBy' in verdict ? { ...verdict, splitBy: [...verdict.splitBy, 'link:S1-L3~S1-L4'] } : verdict)),
    },
  };
  const screen = render(<Screen caseId="hard-01" payload={linked} />);
  expect(screen.getByRole('region', { name: 'Steps' }).textContent).toContain('Possible same dose: S1-L3 and S1-L4');
});

// Spec 008 PR C verification: on a stamped hard-01 the link's separate reading holds intervals from S1-L3 of 21 and 51
// days, so the screen must key each interval by line and days, not line alone.
test('a stamped hard-01, held by its link, renders with no React key warning', async () => {
  const payload = await payloadOf('hard-01');
  const text = ['Name: [REDACTED]', 'Immunisation record', 'MMR Priorix 11 Feb 2025', 'MMR Priorix 03/04/2025 (South Clinic)'];
  const lines = bookletLines(text.join('\n')).slice(2);
  const verified = {
    kind: 'verified',
    entries: lines.map((line) => readEntry(line)!),
    written: new Map(lines.map((line) => [line.id, writtenDates(line.text)[0]!.written])),
    leads: [],
    links: [],
  } as const;
  const assessment = decide(verified, await readChild('data/cases/hard-01/child.json'), { answers: [], travel: [], approvals: [] });
  const stamped: CasePayload = {
    ...payload,
    sources: { S1: bookletLines(text.join('\n')) },
    assessment,
    knowledge: [...payload.knowledge, POLICIES['possible-same-dose']],
  };
  const errors = vi.spyOn(console, 'error').mockImplementation(() => {});
  try {
    const screen = render(<Screen caseId="hard-01" payload={stamped} />);
    expect(screen.getByRole('region', { name: 'Steps' }).textContent).toContain('Possible same dose: S1-L3 and S1-L4');
    expect(errors.mock.calls.map((call) => String(call[0]))).toEqual([]);
  } finally {
    errors.mockRestore();
  }
});

test('a row is one entry line with its product, readings and each antigen status as held, and no dose number', async () => {
  const payload = await payloadOf('hard-01');
  const screen = render(<Screen caseId="hard-01" payload={payload} />);
  const row = within(screen.getByRole('table', { name: 'Doses on the record' })).getByRole('row', { name: /S1-L4/ });
  expect(row.textContent).toContain('Priorix');
  expect(row.textContent).toContain('4 Mar 2025');
  expect(row.textContent).toContain('3 Apr 2025');
  expect(row.querySelectorAll('summary [data-path$=".status"]')).toHaveLength(3);
  expect(row.textContent).not.toMatch(/dose \d/i);
});

// Review D-F3: a row settled by an answer shows the date confirmed beside its readings; an unsettled one shows none.
test.each([
  [[], '4 Mar 2025 or 3 Apr 2025'],
  [['S1-L4=2025-04-03'], '4 Mar 2025 or 3 Apr 2025 Confirmed 3 Apr 2025'],
  [['S1-L4=2025-03-04'], '4 Mar 2025 or 3 Apr 2025 Confirmed 4 Mar 2025'],
  [["S1-L4=I don't know"], '4 Mar 2025 or 3 Apr 2025'],
] as const)('hard-01 %j: the S1-L4 row reads %s', async (answers, read) => {
  const screen = render(<Screen caseId="hard-01" payload={await payloadOf('hard-01', answers)} />);
  const row = within(screen.getByRole('table', { name: 'Doses on the record' })).getByRole('row', { name: /S1-L4/ });
  expect(row.querySelectorAll('td')[1]!.textContent).toBe(read);
});

test('withheld evidence says so and shows no line', async () => {
  const payload = { ...(await payloadOf('hard-01')), sources: { withheld: true } } as const;
  const screen = render(<Screen caseId="hard-01" payload={payload} />);
  expect(screen.getByText('Evidence withheld: an identity value was found.')).toBeTruthy();
  expect(screen.queryByText('MMR Priorix 11 Feb 2025')).toBeNull();
});

// Review B-F1: a plan row shows each flag the engine set, with its id and version, beside the vaccines it qualifies; a row
// with no flag shows none. Spec 016: the rule's approved wording is shown once per plan, under the table, and each flagged
// row's marker links to it.
const R6_WORDING = 'NCIS: MMRV planned as dose 1 at 12-47 months is flagged for clinical advice and consent';

/** The plan's flag notes, and the plan table's own text with its why-traces left out. */
const planFlags = (screen: ReturnType<typeof render>) => {
  const table = screen.getByRole('table', { name: 'Catch-up plan' }).cloneNode(true) as Element;
  table.querySelectorAll('details').forEach((trace) => trace.remove());
  const notes = within(screen.getByRole('region', { name: 'Assessment' })).getByRole('list', { name: 'Flags on this plan' });
  return { notes: [...notes.querySelectorAll('li')].map((note) => note.textContent), table: table.textContent! };
};

test.each([
  ['lead-01', []],
  ['hard-01', ['S1-L4=2025-03-04']],
] as const)('%s %j: every plan row offering MMRV shows the R6 v1 flag and its wording', async (caseId, answers) => {
  const screen = render(<Screen caseId={caseId} payload={await payloadOf(caseId, answers)} />);
  const rows = within(screen.getByRole('table', { name: 'Catch-up plan' }))
    .getAllByRole('row')
    .slice(1);
  expect(rows).toHaveLength(4);
  for (const row of rows) {
    const vaccines = row.querySelectorAll('td')[3]!;
    expect(vaccines.textContent).toContain('MMRV');
    const marker = within(vaccines as HTMLElement).getByRole('link', { name: 'Flag: R6 v1' });
    expect(document.getElementById(marker.getAttribute('href')!.slice(1))!.textContent).toBe(`Flag: R6 v1. ${R6_WORDING}`);
  }
  const { notes, table } = planFlags(screen);
  expect(notes).toEqual([`Flag: R6 v1. ${R6_WORDING}`]);
  expect(table).not.toContain(R6_WORDING);
});

test('routine-01: the varicella row, which the engine flags with nothing, shows no flag', async () => {
  const screen = render(<Screen caseId="routine-01" payload={await payloadOf('routine-01')} />);
  const row = within(screen.getByRole('table', { name: 'Catch-up plan' })).getByRole('row', { name: /varicella/ });
  expect(row.textContent).toContain('VAR');
  expect(row.textContent).not.toContain('Flag');
});

// Spec 013 check 3: a plan date that has a proposed rule in its trace says so beside the date, from the rule's own status,
// and says nothing once an approval record pins the rule or when no proposed rule is in the trace.
const P5_NOTE = ' is the earliest date that works under both readings of proposed rule P5. P5 is awaiting approval.';
const earliestCells = (screen: ReturnType<typeof render>) =>
  within(screen.getByRole('table', { name: 'Catch-up plan' }))
    .getAllByRole('row')
    .slice(1)
    .map((row) => [row.querySelector('th')!.textContent, row.querySelectorAll('td')[2]!.textContent]);

test('hard-01 answered 4 March: the measles, mumps and rubella dates say they rest on proposed rule P5', async () => {
  const screen = render(<Screen caseId="hard-01" payload={await payloadOf('hard-01', ['S1-L4=2025-03-04'])} />);
  const cells = Object.fromEntries(earliestCells(screen));
  for (const antigen of ['measles', 'mumps', 'rubella']) expect(cells[antigen], antigen).toContain(`1 Apr 2025${P5_NOTE}`);
  expect(cells.varicella).not.toContain('proposed');
});

test('hard-01 answered 4 March with P5 approved, and routine-01: no proposed-rule line', async () => {
  const approved = render(
    <Screen
      caseId="hard-01"
      payload={await payloadOf(
        'hard-01',
        ['S1-L4=2025-03-04'],
        [{ item: { id: 'P5', version: 1 }, role: 'medical lead', basis: 'Synthetic sign-off', date: '2026-12-16', simulated: true }],
      )}
    />,
  );
  for (const [, text] of earliestCells(approved)) expect(text).not.toContain('proposed');
  cleanup();
  const routine = render(<Screen caseId="routine-01" payload={await payloadOf('routine-01')} />);
  for (const [, text] of earliestCells(routine)) expect(text).not.toContain('proposed');
});

// Spec 013 check 16: the header shows the visit and birth dates from the payload, and each due row the server's wording of
// its date against the visit, as written: the screen compares no dates.
test('the header shows the visit date and date of birth', async () => {
  const screen = render(<Screen caseId="hard-01" payload={await payloadOf('hard-01')} />);
  const header = screen.container.querySelector('header')!;
  expect(header.textContent).toContain('Visit date: 18 Nov 2026');
  expect(header.textContent).toContain('Date of birth: 15 Jun 2023');
});

test("each due row shows the server's relation to the visit as written, whatever it is", async () => {
  const payload = await payloadOf('hard-01', ['S1-L4=2025-03-04']);
  const served: CasePayload = {
    ...payload,
    dueRelations: payload.dueRelations.map((due, at) => ({
      ...due,
      relation: (['Can be given at this visit (due since this date)', 'Can be given at this visit (due from this date)', 'Not yet due at this visit'] as const)[
        at % 3
      ]!,
    })),
  };
  const screen = render(<Screen caseId="hard-01" payload={served} />);
  const cells = Object.fromEntries(earliestCells(screen));
  expect(cells.measles).toContain('Can be given at this visit (due since this date)');
  expect(cells.mumps).toContain('Can be given at this visit (due from this date)');
  expect(cells.rubella).toContain('Not yet due at this visit');
  expectEveryFactAtItsPath(screen.container, served);
});

// Spec 013 check 14: R6's advice and consent text and rule reference stay; on a dose 2 row the screen adds what the
// combined vaccine would also give, named from the plan's dose 1 rows. The dose 1 row and a row with no flag say nothing more.
test.each([
  ['lead-01', []],
  ['hard-01', ['S1-L4=2025-03-04']],
] as const)('%s %j: R6 on a dose 2 row says MMRV would also give varicella dose 1', async (caseId, answers) => {
  const screen = render(<Screen caseId={caseId} payload={await payloadOf(caseId, answers)} />);
  const vaccines = Object.fromEntries(
    within(screen.getByRole('table', { name: 'Catch-up plan' }))
      .getAllByRole('row')
      .slice(1)
      .map((row) => [row.querySelector('th')!.textContent, row.querySelectorAll('td')[3]!.textContent!]),
  );
  for (const antigen of ['measles', 'mumps', 'rubella']) {
    expect(vaccines[antigen], antigen).toContain('Flag: R6 v1 If MMRV is chosen, it also gives varicella dose 1.');
  }
  expect(vaccines.varicella).toContain('Flag: R6 v1');
  expect(vaccines.varicella).not.toContain('If MMRV is chosen');
  expect(planFlags(screen).notes).toEqual([`Flag: R6 v1. ${R6_WORDING}`]);
});

// Spec 013 check 13 (review 2 F2): each recollection the plan ignores shows in its own masked wording, so a recall and an
// uncertainty read as what they are; the note says the plan uses no recollection and still asks for that clinic's record.
test("lead-01 lists each recollection in its own words, says the plan doesn't use them and asks for that clinic's record", async () => {
  const screen = render(<Screen caseId="lead-01" payload={await payloadOf('lead-01')} />);
  const note = screen.container.querySelector('.lead-note')!;
  expect(note.textContent).toContain("The plan does not use a parent's recollection. Ask the family for that clinic's record.");
  const [recall, uncertainty] = [...note.querySelectorAll('li')].map((item) => item.textContent);
  expect(recall).toBe('S2-L1: Mother says a second MMR was given at a clinic in March 2025');
  expect(uncertainty).toBe('S2-L2: She is not sure about chickenpox');
  expect(note.textContent).not.toContain('recalls a dose');
  expect(note.compareDocumentPosition(screen.getByRole('table', { name: 'Catch-up plan' })) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
  expectEveryFactAtItsPath(screen.container, await payloadOf('lead-01'));
});

test('with the evidence withheld, the lead note names the lines and shows no wording', async () => {
  const payload = { ...(await payloadOf('lead-01')), sources: { withheld: true } } as const;
  const screen = render(<Screen caseId="lead-01" payload={payload} />);
  const note = screen.container.querySelector('.lead-note')!;
  expect([...note.querySelectorAll('li')].map((item) => item.textContent)).toEqual(['S2-L1', 'S2-L2']);
  expect(note.textContent).not.toContain('Mother says');
});

test.each(['hard-01', 'routine-01'])('%s has no recollection and shows no note about one', async (caseId) => {
  const screen = render(<Screen caseId={caseId} payload={await payloadOf(caseId)} />);
  expect(screen.container.querySelector('.lead-note')).toBeNull();
});

// Spec 013 check 4: a generated case says it was read by code, and what that leaves out.
test('a generated case is labelled as read by code, without the operations page approvals; a demo case carries no such label', async () => {
  const demo = await payloadOf('routine-01');
  const generated: CasePayload = { ...demo, reader: 'code' };
  const label = 'Assessed by the rules alone, without the AI model. Simulated approvals made on the operations page are not included.';
  expect(render(<Screen caseId="gen-001" payload={generated} />).getByRole('region', { name: 'Assessment' }).textContent).toContain(label);
  cleanup();
  expect(render(<Screen caseId="routine-01" payload={demo} />).container.textContent).not.toContain('Assessed by the rules alone');
});

// ADR 0007: the booklet is served masked; the screen shows each masked value as a quiet "hidden" mark, and says why once.
test('a masked value in the booklet shows as "hidden", explained once under the Booklet heading', async () => {
  const screen = render(<Screen caseId="routine-01" payload={await payloadOf('routine-01')} />);
  const evidence = screen.getByRole('region', { name: 'Evidence' });
  expect(evidence.textContent).toContain('Names and IDs are hidden from the AI model.');
  expect(evidence.textContent).not.toContain('[REDACTED]');
  const identity = evidence.querySelector('[id="S1-L1"]')!;
  const marks = within(identity as HTMLElement).getAllByTitle('Hidden from the AI model');
  expect(marks.map((mark) => mark.textContent)).toEqual(['hidden', 'hidden']);
});

// A line id is a citation; standing alone, as a gutter or a chip, it says what it cites when pointed at.
test('a line id in the evidence gutter and in a trace chip names its booklet line', async () => {
  const screen = render(<Screen caseId="routine-01" payload={await payloadOf('routine-01')} />);
  expect(screen.getByRole('region', { name: 'Evidence' }).querySelector('[id="S1-L3"] [title]')!.getAttribute('title')).toBe('Booklet line 3');
  expect(screen.container.querySelector('a[href="#S1-L3"]')!.getAttribute('title')).toBe('Booklet line 3');
});
