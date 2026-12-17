import fc from 'fast-check';
import { expect, test } from 'vitest';
import { assess } from '../../src/decide/assess.ts';
import { POLICIES } from '../../src/knowledge/policies.ts';
import { ALIASES, PRODUCTS } from '../../src/knowledge/products.ts';
import { RULES } from '../../src/knowledge/rules.ts';
import type { Answer, ApprovalRecord, Assessment, Because, DimensionId, Entry, IsoDate, KnowledgeRef, LineId, UnsupportedEntry } from '../../src/types.ts';
import { assessCase } from '../cli.ts';
import { APPROVALS, CHILD, history, PROPERTY_TIMEOUT_MS, withUnsupported } from './histories.ts';
import { CURRENT } from '../knowledge/current.ts';

const rules: readonly KnowledgeRef[] = Object.values(RULES).map((rule) => rule.key);
const products: readonly KnowledgeRef[] = Object.values(PRODUCTS).map((product) => product.key);
const PRIORIX = { product: PRODUCTS.Priorix.key, alias: ALIASES['alias:Priorix'].key, antigens: PRODUCTS.Priorix.antigens };
const policies: readonly KnowledgeRef[] = Object.values(POLICIES).map((policy) => policy.key);
const proposedAliases: readonly KnowledgeRef[] = Object.values(ALIASES).flatMap((alias) => (alias.status === 'proposed' ? [alias.key] : []));
const resolves = (ref: KnowledgeRef, table: readonly KnowledgeRef[]) => table.some(({ id, version }) => id === ref.id && version === ref.version);
/** An alias resolves when it is in the table and links to the product the entry or verdict names. */
const aliasLinks = (alias: KnowledgeRef, product: KnowledgeRef) =>
  Object.values(ALIASES).some((known) => resolves(alias, [known.key]) && resolves(product, [known.product]));

/** Every reference in an assessment that doesn't resolve to the knowledge base, the case's own entries or the approvals submitted. */
function dangling(assessment: Assessment, submitted: readonly ApprovalRecord[] = [], given: readonly Answer[] = []): string[] {
  const entries: readonly Entry[] = assessment.kind === 'assessed' ? assessment.entries : 'entries' in assessment ? assessment.entries : [];
  const lines = new Set(entries.map((entry) => entry.line));
  const proposed = new Set(Object.values(RULES).flatMap((rule) => (rule.status === 'proposed' ? [`rule:${rule.key.id}`] : [])));
  const read = entries.filter((entry) => 'antigens' in entry);
  const unsupported = entries.filter((entry): entry is UnsupportedEntry => !('antigens' in entry));
  const readLines = new Set<string>(read.map((entry) => entry.line));
  /** A link joins two different read entries of the case. */
  const linkResolves = (id: string) => {
    const ends = id.slice('link:'.length).split('~');
    return ends.length === 2 && ends[0] !== ends[1] && ends.every((line) => readLines.has(line));
  };
  const dimensionResolves = (id: string) =>
    id.startsWith('link:')
      ? linkResolves(id)
      : id.startsWith('date:')
        ? lines.has(id.slice('date:'.length) as Entry['line'])
        : id.startsWith('product:')
          ? unsupported.some((entry) => `product:${entry.line}` === id)
          : proposed.has(id);
  /** The approvals and answers a trace cites that weren't submitted or given; an answer must also name one of its entry's readings. */
  const pinnedMissing = (owner: string, { approvals, answers }: Pick<Because, 'approvals' | 'answers'>) => [
    ...(approvals ?? [])
      .filter(
        (item) =>
          !resolves(
            item,
            submitted.map(({ item }) => item),
          ),
      )
      .map((item) => `${owner} approval ${item.id}`),
    ...(answers ?? [])
      .filter(
        (answer) =>
          !given.some((other) => other.line === answer.line && other.reading === answer.reading) ||
          !entries.some((entry) => entry.line === answer.line && entry.readings.includes(answer.reading)),
      )
      .map((answer) => `${owner} answer ${answer.line}=${answer.reading}`),
  ];
  /** A trace's rules resolve to the rules table; possible-same-dose resolves only beside a link it holds (spec 008). */
  const sameDose = POLICIES['possible-same-dose'].key;
  const ruleResolves = (rule: KnowledgeRef, dimensions: readonly DimensionId[]) =>
    resolves(rule, rules) || (resolves(rule, [sameDose]) && dimensions.some((id) => id.startsWith('link:')));
  const missing = [
    ...read.filter((entry) => !resolves(entry.product, products)).map((entry) => `${entry.line} product ${entry.product.id}`),
    ...read.filter((entry) => !aliasLinks(entry.alias, entry.product)).map((entry) => `${entry.line} alias ${entry.alias.id}`),
    ...unsupported.filter((entry) => !resolves(entry.policy, policies)).map((entry) => `${entry.line} policy ${entry.policy.id}`),
    ...unsupported
      .filter(({ awaitingApproval }) => awaitingApproval && !resolves(awaitingApproval, proposedAliases))
      .map((entry) => `${entry.line} awaiting ${entry.awaitingApproval!.id}`),
    ...(assessment.kind === 'escalated' ? assessment.lines.filter((line) => !lines.has(line)).map((line) => `escalation line ${line}`) : []),
  ];
  if (assessment.kind !== 'assessed') return missing;
  const { question, awaitingApproval } = assessment;
  if (question && !resolves(question.policy, policies)) missing.push(`question policy ${question.policy.id}`);
  if (question && !dimensionResolves(question.dimension)) missing.push(`question dimension ${question.dimension}`);
  const proposedItems = [...Object.values(RULES).flatMap((rule) => (rule.status === 'proposed' ? [rule.key] : [])), ...proposedAliases];
  missing.push(...(awaitingApproval ?? []).filter((item) => !resolves(item, proposedItems)).map((item) => `awaiting ${item.id}`));
  // Spec 003 check 11: every plan date and flag cites rules, lines and dimensions that resolve, and names what splits it.
  for (const { antigen, because, ...plan } of assessment.plan) {
    const flags = plan.status === 'due' ? plan.flags : [];
    missing.push(
      ...because.rules.filter((rule) => !ruleResolves(rule, because.dimensions)).map((rule) => `${antigen} plan rule ${rule.id} v${rule.version}`),
      ...flags.filter((rule) => !resolves(rule, rules)).map((rule) => `${antigen} plan rule ${rule.id} v${rule.version}`),
    );
    missing.push(...flags.filter((flag) => !because.rules.some((rule) => rule.id === flag.id)).map((flag) => `${antigen} plan flag ${flag.id} uncited`));
    missing.push(...because.lines.filter((used) => !lines.has(used)).map((used) => `${antigen} plan line ${used}`));
    missing.push(...because.dimensions.filter((id) => !dimensionResolves(id)).map((id) => `${antigen} plan dimension ${id}`));
    missing.push(...pinnedMissing(`${antigen} plan`, because));
    if (plan.status === 'needs_review')
      missing.push(...plan.splitBy.filter((id) => !because.dimensions.includes(id)).map((id) => `${antigen} plan split ${id} untraced`));
  }
  for (const { line, because, ...verdict } of assessment.verdicts) {
    missing.push(...because.rules.filter((rule) => !ruleResolves(rule, because.dimensions)).map((rule) => `${line} rule ${rule.id} v${rule.version}`));
    missing.push(...because.lines.filter((used) => !lines.has(used)).map((used) => `${line} line ${used}`));
    if (!resolves(because.product, products)) missing.push(`${line} product ${because.product.id}`);
    if (!aliasLinks(because.alias, because.product)) missing.push(`${line} alias ${because.alias.id}`);
    missing.push(...(because.travel ?? []).filter((used) => !lines.has(used)).map((used) => `${line} travel ${used}`));
    missing.push(...because.dimensions.filter((id) => !dimensionResolves(id)).map((id) => `${line} dimension ${id}`));
    missing.push(...pinnedMissing(line, because));
    if ('splitBy' in verdict) missing.push(...verdict.splitBy.filter((id) => !because.dimensions.includes(id)).map((id) => `${line} split ${id} untraced`));
  }
  return missing;
}

// Invariant 2 and ADR 0011: every reference in the why-trace resolves to a knowledge item or to the case's evidence.
// Code review of PR 5, finding 1: an answer a verdict cites names an answer given and one of its entry's readings.
test('hard-01 answered cites an answer that resolves, and an answer not given is reported', () => {
  const given: Answer[] = [{ line: 'S1-L4', reading: '2025-04-03' }];
  const assessment: Assessment = JSON.parse(assessCase('hard-01', 'data/cases', ['--answer', 'S1-L4=2025-04-03']).stdout);
  expect(dangling(assessment, [], given)).toEqual([]);
  expect(new Set(dangling(assessment))).toEqual(new Set(['S1-L4 answer S1-L4=2025-04-03']));
});

// Code review of PR 6, finding 4, and verification defect 3: a plan cites the approval and the answer that chose its
// baseline (P5 approved; hard-01 answered 4 March), and each resolves only when it was submitted or given.
test('a plan cites the approval and the answer that chose its baseline, and they resolve only when given', () => {
  const p5 = APPROVALS.filter(({ item }) => item.id === 'P5');
  const entries: Entry[] = [
    { line: 'S1-L1', ...PRIORIX, readings: ['2022-01-01'] },
    { line: 'S1-L2', ...PRIORIX, readings: ['2022-01-12'] },
  ];
  const pinned = assess(entries, { dob: '2020-01-01', visit: '2022-01-20' }, [], [], { ...CURRENT, approvals: p5 });
  expect(pinned.kind === 'assessed' && pinned.plan[0]!.because.approvals).toEqual([RULES.P5.key]);
  expect(dangling(pinned, p5)).toEqual([]);
  expect(dangling(pinned)).toContain('measles plan approval P5');

  const given: Answer[] = [{ line: 'S1-L4', reading: '2025-03-04' }];
  const answered: Assessment = JSON.parse(assessCase('hard-01', 'data/cases', ['--answer', 'S1-L4=2025-03-04']).stdout);
  expect(answered.kind === 'assessed' && answered.plan[0]!.because.answers).toEqual(given);
  expect(dangling(answered, [], given)).toEqual([]);
  expect(dangling(answered)).toContain('measles plan answer S1-L4=2025-03-04');
});

/** routine-01's booklet lines as the synthetic fixture writes them: line, reading, alias and the product it names. */
const ROUTINE_01 = [
  { line: 'S1-L3', readings: ['2024-03-14'], alias: ALIASES['alias:Priorix'].key, product: PRODUCTS.Priorix.key },
  { line: 'S1-L4', readings: ['2024-03-14'], alias: ALIASES['alias:Varivax'].key, product: PRODUCTS.VARIVAX.key },
  { line: 'S1-L5', readings: ['2024-06-20'], alias: ALIASES['alias:M-M-R II'].key, product: PRODUCTS['M-M-R II'].key },
];

/**
 * Spec 004 check 2: a resolvable link can still name the wrong brand, so routine-01's entries are pinned to the booklet,
 * each verdict to its entry, and each plan to the lines and rule versions it rests on.
 */
function routine01Cites(assessment: Assessment) {
  if (assessment.kind !== 'assessed') throw new Error(`expected an assessment, got ${assessment.reason}`);
  expect(dangling(assessment)).toEqual([]);
  expect(
    assessment.entries.map((entry) =>
      'product' in entry ? { line: entry.line, readings: entry.readings, alias: entry.alias, product: entry.product } : entry,
    ),
  ).toEqual(ROUTINE_01);
  for (const { line, because } of assessment.verdicts) {
    const entry = ROUTINE_01.find((pinned) => pinned.line === line)!;
    expect({ product: because.product, alias: because.alias }).toEqual({ product: entry.product, alias: entry.alias });
  }
  const [R2, R3, R5] = [
    { id: 'R2', version: 1 },
    { id: 'R3', version: 2 },
    { id: 'R5', version: 2 },
  ];
  expect(assessment.plan.map(({ antigen, because }) => [antigen, because.lines, because.rules])).toEqual([
    ...['measles', 'mumps', 'rubella'].map((antigen) => [antigen, ['S1-L3', 'S1-L5'], [R2]]),
    ['varicella', ['S1-L4'], [R3, R5]],
  ]);
}

test("routine-01's entries, verdicts and plans cite the booklet's own brands and the rules they rest on", () => {
  routine01Cites(JSON.parse(assessCase('routine-01').stdout));
});

test("every reference in hard-01's assessment resolves", () => {
  const assessment: Assessment = JSON.parse(assessCase('hard-01').stdout);
  expect(assessment.kind).toBe('assessed');
  expect(dangling(assessment)).toEqual([]);
});

test('an escalation after verification keeps the verified entries, and its references resolve', () => {
  const entry: Entry = {
    line: 'S1-L3',
    product: PRODUCTS.Priorix.key,
    alias: ALIASES['alias:Priorix'].key,
    antigens: PRODUCTS.Priorix.antigens,
    readings: ['2019-02-11'],
  };
  const assessment = assess([entry], CHILD, [], [], CURRENT);
  expect(assessment).toEqual({ kind: 'escalated', reason: 'outside_child_dates', lines: ['S1-L3'], entries: [entry] });
  expect(dangling(assessment)).toEqual([]);
});

// Spec 003 check 6: an unsupported entry's policy, its alias awaiting approval and its product dimension resolve, and
// each is reported when it doesn't (an unknown policy version, an approved alias, a product dimension on a read line).
test("an unsupported entry's references resolve, and broken ones are reported", () => {
  const read = (line: LineId, date: IsoDate): Entry => ({ line, ...PRIORIX, readings: [date] });
  const unsupported = (line: LineId, date: IsoDate, awaitingApproval?: KnowledgeRef): UnsupportedEntry => ({
    line,
    readings: [date],
    status: 'unsupported',
    policy: POLICIES['unknown-product'].key,
    ...(awaitingApproval && { awaitingApproval }),
  });
  const entries = [
    read('S1-L1', '2021-01-04'),
    unsupported('S1-L2', '2021-02-22', ALIASES['alias:MMR-II'].key),
    read('S1-L3', '2021-03-05'),
    unsupported('S1-L4', '2021-06-01'),
  ];
  const assessment = assess(entries, CHILD, [], [], CURRENT);
  if (assessment.kind !== 'assessed') throw new Error(`expected an assessment, got ${assessment.reason}`);
  expect(assessment.verdicts.some((verdict) => 'splitBy' in verdict && verdict.splitBy.includes('product:S1-L2'))).toBe(true);
  expect(dangling(assessment)).toEqual([]);
  // Approved, the alias reads S1-L2 as M-M-R II, and the verdicts that relied on it name the approval.
  const approval = { item: ALIASES['alias:MMR-II'].key, role: 'medical lead', basis: 'Synthetic', date: '2026-12-17', simulated: true } as const;
  const approved = assess(entries, CHILD, [], [], { ...CURRENT, approvals: [approval] });
  expect(approved.kind === 'assessed' && approved.verdicts.some((verdict) => verdict.because.approvals !== undefined)).toBe(true);
  expect(dangling(approved, [approval])).toEqual([]);
  expect(new Set(dangling(approved))).toEqual(new Set(['S1-L2 approval alias:MMR-II', 'S1-L3 approval alias:MMR-II']));

  const broken: Assessment = {
    ...assessment,
    entries: [
      read('S1-L1', '2021-01-04'),
      unsupported('S1-L2', '2021-02-22', ALIASES['alias:Priorix'].key),
      read('S1-L3', '2021-03-05'),
      { ...unsupported('S1-L4', '2021-06-01'), policy: { id: 'unknown-product', version: 9 } },
    ],
    verdicts: assessment.verdicts.map((verdict) => ({
      ...verdict,
      because: { ...verdict.because, dimensions: [...verdict.because.dimensions, 'product:S1-L1'] },
    })),
  };
  expect(new Set(dangling(broken))).toEqual(
    new Set(['S1-L2 awaiting alias:Priorix', 'S1-L4 policy unknown-product', 'S1-L1 dimension product:S1-L1', 'S1-L3 dimension product:S1-L1']),
  );
});

// Spec 008 task 15: a link dimension resolves to two read entries of the case, and possible-same-dose resolves only in a
// trace that also holds a link dimension; each is reported when it doesn't.
test("a conflict pair's link and policy resolve, and broken ones are reported", () => {
  const entries: Entry[] = [
    { line: 'S1-L1', ...PRIORIX, readings: ['2021-03-01'] },
    { line: 'S1-L2', ...PRIORIX, readings: ['2021-03-15'], recorder: 'South Clinic' },
  ];
  const assessment = assess(entries, CHILD, [], [], CURRENT);
  if (assessment.kind !== 'assessed') throw new Error(`expected an assessment, got ${assessment.reason}`);
  expect(assessment.verdicts.every((verdict) => 'splitBy' in verdict && verdict.splitBy.includes('link:S1-L1~S1-L2'))).toBe(true);
  expect(dangling(assessment)).toEqual([]);

  const [held] = assessment.verdicts;
  const broken: Assessment = {
    ...assessment,
    verdicts: [
      // The policy cited with no link in the trace, and a link naming a line the case doesn't hold.
      { ...held!, because: { ...held!.because, dimensions: held!.because.dimensions.filter((id) => !id.startsWith('link:')) } },
      { ...held!, line: 'S1-L2', because: { ...held!.because, dimensions: [...held!.because.dimensions, 'link:S1-L1~S1-L9'] } },
    ],
  };
  expect(dangling(broken)).toEqual(['S1-L1 rule possible-same-dose v1', 'S1-L1 split link:S1-L1~S1-L2 untraced', 'S1-L2 dimension link:S1-L1~S1-L9']);

  // Code review of PR C, finding 3: a link must join two different lines.
  const selfLinked: Assessment = {
    ...assessment,
    verdicts: [{ ...held!, because: { ...held!.because, dimensions: [...held!.because.dimensions, 'link:S1-L1~S1-L1'] } }],
  };
  expect(dangling(selfLinked)).toEqual(['S1-L1 dimension link:S1-L1~S1-L1']);
});

test(
  'every reference resolves in generated assessments',
  () => {
    fc.assert(
      fc.property(fc.oneof(history, withUnsupported), fc.subarray([...APPROVALS]), ({ entries, travel }, approvals) => {
        expect(dangling(assess(entries, CHILD, travel, [], { ...CURRENT, approvals }), approvals)).toEqual([]);
      }),
    );
  },
  PROPERTY_TIMEOUT_MS,
);
