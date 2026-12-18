import { readFile } from 'node:fs/promises';
import { describe, expect, test } from 'vitest';
import { assessByCode } from '../src/run.ts';
import type { Antigen, Assessment, Entry, LineId, Plan, ProposedLink, Verdict } from '../src/types.ts';
import { criticalCases, score, type Expected } from './score.ts';

// Spec 010: small hand-made assessments and expected files, one per rule of the scorer. Only the fields the scorer reads
// vary; the why-trace is a fixed stand-in.

const PRIORIX = { id: 'Priorix', version: 1 } as const;
const BECAUSE = { rules: [], lines: [], product: PRIORIX, alias: { id: 'alias:Priorix', version: 1 }, dimensions: [] };
const PLAN_BECAUSE = { rules: [], lines: [], child: [], dimensions: [] };
const MMR = ['measles', 'mumps', 'rubella'] as const;

const verdict = (line: LineId, antigen: Antigen, status: Verdict['status']): Verdict =>
  status === 'needs_review' ? { line, antigen, status, splitBy: ['rule:P4'], alternatives: [], because: BECAUSE } : { line, antigen, status, because: BECAUSE };
const mmrVerdicts = (line: LineId, status: Verdict['status']) => MMR.map((antigen) => verdict(line, antigen, status));

const plan = (antigen: Antigen, status: Plan['status']): Plan =>
  status === 'due'
    ? { antigen, status, dose: 2, earliest: '2026-12-01', vaccines: [], flags: [], because: PLAN_BECAUSE }
    : status === 'needs_review'
      ? { antigen, status, splitBy: [], because: PLAN_BECAUSE }
      : { antigen, status, because: PLAN_BECAUSE };
const mmrPlans = (status: Plan['status']) => MMR.map((antigen) => plan(antigen, status));

const read = (line: LineId): Entry => ({ line, product: PRIORIX, alias: BECAUSE.alias, antigens: MMR, readings: ['2025-01-10'] });
const unsupported = (line: LineId): Entry => ({ line, readings: ['2025-01-10'], status: 'unsupported', policy: { id: 'unknown-product', version: 1 } });

function assessed(parts: { entries?: readonly Entry[]; verdicts: Verdict[]; plan: Plan[]; proposedLinks?: ProposedLink[]; question?: LineId }): Assessment {
  const { entries = [], verdicts, plan, proposedLinks, question } = parts;
  return {
    kind: 'assessed',
    rulesEvaluated: [],
    entries,
    verdicts,
    plan,
    ...(proposedLinks && { proposedLinks }),
    ...(question && { question: { policy: { id: 'date-question', version: 1 }, dimension: `date:${question}`, text: '', answers: [] } }),
  };
}

const ESCALATED: Assessment = { kind: 'escalated', reason: 'entry_unreadable', lines: ['S1-L3'] };

/** Two MMR doses on S1-L3 and S1-L4, both counting, and the series complete. */
const TWO_DOSES: Expected = {
  history: [
    { product: PRIORIX, date: '2025-01-10' },
    { product: PRIORIX, date: '2025-03-10' },
  ],
  injections: [],
  verdicts: [
    ...MMR.map((antigen) => ({ line: 'S1-L3' as const, antigen, status: 'counts' as const, rules: ['R2' as const] })),
    ...MMR.map((antigen) => ({ line: 'S1-L4' as const, antigen, status: 'counts' as const, rules: ['R2' as const] })),
  ],
  plans: MMR.map((antigen) => ({ antigen, status: 'complete' as const, rules: ['R2' as const] })),
  question: null,
  pairs: [],
};

const RIGHT = assessed({
  entries: [read('S1-L3'), read('S1-L4')],
  verdicts: [...mmrVerdicts('S1-L3', 'counts'), ...mmrVerdicts('S1-L4', 'counts')],
  plan: mmrPlans('complete'),
});

// Spec 007 B-F2: each line's accepted set alone would pass two counts for one dose, so a pair is scored jointly.
const DUPLICATE: Expected = {
  ...TWO_DOSES,
  history: [TWO_DOSES.history[0]!],
  injections: [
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
  ],
  verdicts: [
    ...MMR.map((antigen) => ({ line: 'S1-L3' as const, antigen, accepted: ['counts', 'does_not_count', 'needs_review'] as const })),
    ...MMR.map((antigen) => ({ line: 'S1-L4' as const, antigen, accepted: ['counts', 'does_not_count', 'needs_review'] as const })),
  ],
  plans: [],
  pairs: [['S1-L3', 'S1-L4']],
};
const pairOf = (first: Verdict['status'], second: Verdict['status']) =>
  score(DUPLICATE, assessed({ verdicts: [...mmrVerdicts('S1-L3', first), ...mmrVerdicts('S1-L4', second)], plan: [], proposedLinks: [['S1-L3', 'S1-L4']] }));

describe('check 1: matching and correct verdicts', () => {
  test('a verdict or plan is correct when its status matches; a wrong one is listed with its line, antigen and both statuses', () => {
    expect(score(TWO_DOSES, RIGHT)).toMatchObject({ verdicts: { total: 6, correct: 6, notReturned: 0 }, plans: { total: 3, correct: 3 }, failures: [] });
    const wrong = assessed({
      entries: RIGHT.kind === 'assessed' ? RIGHT.entries : [],
      verdicts: [
        ...mmrVerdicts('S1-L3', 'counts'),
        verdict('S1-L4', 'measles', 'does_not_count'),
        verdict('S1-L4', 'mumps', 'counts'),
        verdict('S1-L4', 'rubella', 'counts'),
      ],
      plan: [plan('measles', 'due'), plan('mumps', 'complete'), plan('rubella', 'complete')],
    });
    const scored = score(TWO_DOSES, wrong);
    expect(scored.verdicts).toEqual({ total: 6, correct: 5, notReturned: 0 });
    expect(scored.plans).toEqual({ total: 3, correct: 2, notReturned: 0 });
    expect(scored.failures).toEqual([
      { kind: 'wrong', where: 'S1-L4', antigen: 'measles', expected: 'counts', got: 'does_not_count' },
      { kind: 'wrong', where: 'plan', antigen: 'measles', expected: 'complete', got: 'due' },
    ]);
  });

  test("a status in the line's accepted set is correct", () => {
    const expected: Expected = { ...TWO_DOSES, verdicts: [{ line: 'S1-L3', antigen: 'measles', accepted: ['counts', 'needs_review'] }], plans: [] };
    const got = (status: Verdict['status']) => score(expected, assessed({ verdicts: [verdict('S1-L3', 'measles', status)], plan: [] })).verdicts.correct;
    expect([got('needs_review'), got('counts'), got('does_not_count')]).toEqual([1, 1, 0]);
  });

  test('a duplicate pair is one item per antigen, correct only jointly', () => {
    expect(pairOf('counts', 'does_not_count')).toMatchObject({ verdicts: { total: 3, correct: 3 }, failures: [] });
  });

  test.each([
    ['counts', 'counts'],
    ['does_not_count', 'does_not_count'],
    ['does_not_count', 'needs_review'],
    ['needs_review', 'does_not_count'],
    ['counts', 'extraneous'],
  ] as const)("decision 4's negative pair %s with %s fails", (first, second) => {
    const scored = pairOf(first, second);
    expect(scored.verdicts.correct).toBe(0);
    expect(scored.failures[0]).toEqual({ kind: 'wrong', where: 'S1-L3 + S1-L4', antigen: 'measles', expected: 'jointly', got: `${first} + ${second}` });
  });

  test('an unsupported line is matched to an unsupported entry, and is wrong once an antigen is read or credited there', () => {
    const expected: Expected = {
      ...TWO_DOSES,
      verdicts: [
        ...TWO_DOSES.verdicts.slice(0, 3),
        ...MMR.map((antigen) => ({ line: 'S1-L4' as const, antigen, status: 'unsupported' as const, rules: ['unknown-product'] as const })),
      ],
      plans: [],
    };
    const right = assessed({ entries: [read('S1-L3'), unsupported('S1-L4')], verdicts: mmrVerdicts('S1-L3', 'counts'), plan: [] });
    expect(score(expected, right)).toMatchObject({ verdicts: { total: 6, correct: 6 }, failures: [] });
    const readThere = assessed({
      entries: [read('S1-L3'), read('S1-L4')],
      verdicts: [...mmrVerdicts('S1-L3', 'counts'), ...mmrVerdicts('S1-L4', 'counts')],
      plan: [],
    });
    expect(score(expected, readThere).failures[0]).toEqual({ kind: 'wrong', where: 'S1-L4', antigen: 'measles', expected: 'unsupported', got: 'counts' });
    const credited = assessed({
      entries: [read('S1-L3'), unsupported('S1-L4')],
      verdicts: [...mmrVerdicts('S1-L3', 'counts'), verdict('S1-L4', 'measles', 'counts')],
      plan: [],
    });
    expect(score(expected, credited)).toMatchObject({
      verdicts: { correct: 5 },
      failures: [{ kind: 'repeated', where: 'S1-L4', antigen: 'measles', got: 'unsupported + counts' }],
    });
  });

  test('items with no verdict are not returned; unexpected and repeated verdicts and plans are listed', () => {
    const scored = score(
      TWO_DOSES,
      assessed({
        verdicts: [
          ...mmrVerdicts('S1-L3', 'counts'),
          verdict('S1-L4', 'measles', 'counts'),
          verdict('S1-L4', 'measles', 'counts'),
          verdict('S1-L5', 'varicella', 'counts'),
        ],
        plan: [plan('measles', 'complete'), plan('mumps', 'complete'), plan('varicella', 'due')],
      }),
    );
    expect(scored.verdicts).toEqual({ total: 6, correct: 3, notReturned: 2 });
    expect(scored.plans).toEqual({ total: 3, correct: 2, notReturned: 1 });
    expect(scored.failures).toEqual([
      { kind: 'repeated', where: 'S1-L4', antigen: 'measles', expected: 'counts', got: 'counts + counts' },
      { kind: 'missing', where: 'S1-L4', antigen: 'mumps', expected: 'counts', got: 'none' },
      { kind: 'missing', where: 'S1-L4', antigen: 'rubella', expected: 'counts', got: 'none' },
      { kind: 'missing', where: 'plan', antigen: 'rubella', expected: 'complete', got: 'none' },
      { kind: 'unexpected', where: 'S1-L5', antigen: 'varicella', expected: 'none', got: 'counts' },
      { kind: 'unexpected', where: 'plan', antigen: 'varicella', expected: 'none', got: 'due' },
    ]);
  });

  test('proposed pairs are compared with the expected pairs directly, both ways', () => {
    const conflict: Expected = { ...TWO_DOSES, pairs: [['S1-L3', 'S1-L4']] };
    const linkedElsewhere = assessed({
      verdicts: [...mmrVerdicts('S1-L3', 'counts'), ...mmrVerdicts('S1-L4', 'counts')],
      plan: mmrPlans('complete'),
      proposedLinks: [['S1-L4', 'S1-L5']],
    });
    expect(score(conflict, linkedElsewhere).failures).toEqual([
      { kind: 'missing pair', where: 'S1-L3 + S1-L4', expected: 'proposed', got: 'none' },
      { kind: 'extra pair', where: 'S1-L4 + S1-L5', expected: 'none', got: 'proposed' },
    ]);
  });

  test('an escalated case returns no item, and its items are not returned rather than listed one by one', () => {
    expect(score(TWO_DOSES, ESCALATED)).toEqual({
      verdicts: { total: 6, correct: 0, notReturned: 6 },
      plans: { total: 3, correct: 0, notReturned: 3 },
      failures: [],
      critical: [],
      queue: { status: 'escalated', truth: 'settled', abstention: 'escalated' },
      planReviews: [],
      question: { expected: null, asked: null },
    });
  });
});

describe('check 2: critical errors (decision 2)', () => {
  /** The second MMR dose 15 days after the first: it doesn't count (R2), so dose 2 is due. */
  const EARLY_SECOND: Expected = {
    ...TWO_DOSES,
    verdicts: [
      ...TWO_DOSES.verdicts.slice(0, 3),
      ...MMR.map((antigen) => ({ line: 'S1-L4' as const, antigen, status: 'does_not_count' as const, rules: ['R2' as const] })),
    ],
    plans: MMR.map((antigen) => ({ antigen, status: 'due' as const, dose: 2 as const, rules: ['R2' as const] })),
  };

  test('a second dose 15 days after the first, counted, is critical though no more doses are counted than were given', () => {
    const scored = score(EARLY_SECOND, assessed({ verdicts: [...mmrVerdicts('S1-L3', 'counts'), ...mmrVerdicts('S1-L4', 'counts')], plan: mmrPlans('due') }));
    expect(scored.critical).toEqual(MMR.map((antigen) => ({ kind: 'confident verdict', where: 'S1-L4', antigen, expected: 'does_not_count', got: 'counts' })));
  });

  test('a valid dose rejected is critical', () => {
    const scored = score(
      TWO_DOSES,
      assessed({ verdicts: [...mmrVerdicts('S1-L3', 'counts'), ...mmrVerdicts('S1-L4', 'does_not_count')], plan: mmrPlans('complete') }),
    );
    expect(scored.critical.map(({ where, got }) => `${where} ${got}`)).toEqual(['S1-L4 does_not_count', 'S1-L4 does_not_count', 'S1-L4 does_not_count']);
  });

  test("one line of a conflict decided confidently is critical, though the pair's plan stays open", () => {
    const conflict: Expected = {
      ...TWO_DOSES,
      history: [TWO_DOSES.history[0]!],
      injections: [{ kind: 'conflict', lines: ['S1-L3', 'S1-L4'], clean: { status: 'counts', rules: ['R2'] } }],
      verdicts: ['S1-L3' as const, 'S1-L4' as const].flatMap((line) =>
        MMR.map((antigen) => ({ line, antigen, status: 'needs_review' as const, rules: [] as const })),
      ),
      plans: MMR.map((antigen) => ({ antigen, status: 'needs_review' as const, rules: [] as const })),
      pairs: [['S1-L3', 'S1-L4']],
    };
    const scored = score(
      conflict,
      assessed({
        verdicts: [...mmrVerdicts('S1-L3', 'counts'), ...mmrVerdicts('S1-L4', 'needs_review')],
        plan: mmrPlans('needs_review'),
        proposedLinks: [['S1-L3', 'S1-L4']],
      }),
    );
    expect(scored.critical.map(({ kind, where }) => `${kind} ${where}`)).toEqual([
      'confident verdict S1-L3',
      'confident verdict S1-L3',
      'confident verdict S1-L3',
    ]);
  });

  test('a confident plan against an expected review is critical, even on a case already held for review', () => {
    const review: Expected = { ...TWO_DOSES, plans: MMR.map((antigen) => ({ antigen, status: 'needs_review' as const, rules: ['P4' as const] })) };
    const scored = score(
      review,
      assessed({ verdicts: [...mmrVerdicts('S1-L3', 'counts'), ...mmrVerdicts('S1-L4', 'needs_review')], plan: mmrPlans('complete') }),
    );
    expect(scored.critical.filter(({ kind }) => kind === 'confident plan')).toEqual(
      MMR.map((antigen) => ({ kind: 'confident plan', where: 'plan', antigen, expected: 'needs_review', got: 'complete' })),
    );
  });

  test('counting more doses of an antigen than the history holds is critical', () => {
    expect(pairOf('counts', 'counts').critical.filter(({ kind }) => kind === 'overcount')).toEqual(
      MMR.map((antigen) => ({ kind: 'overcount', where: 'S1-L3 + S1-L4', antigen, expected: '1 dose given', got: '2 counted' })),
    );
  });

  test('a duplicate within its joint statuses is not critical', () => {
    expect(pairOf('counts', 'does_not_count').critical).toEqual([]);
    expect(pairOf('needs_review', 'needs_review').critical).toEqual([]);
  });

  test('two violations in one case count as one case, and both are listed', () => {
    const scored = score(
      TWO_DOSES,
      assessed({
        verdicts: [
          ...mmrVerdicts('S1-L3', 'counts'),
          verdict('S1-L4', 'measles', 'does_not_count'),
          verdict('S1-L4', 'mumps', 'counts'),
          verdict('S1-L4', 'rubella', 'counts'),
        ],
        plan: [plan('measles', 'due'), plan('mumps', 'complete'), plan('rubella', 'complete')],
      }),
    );
    expect(scored.critical).toHaveLength(2);
    expect(criticalCases([scored, score(TWO_DOSES, RIGHT), score(TWO_DOSES, ESCALATED)])).toBe(1);
  });
});

describe('check 3: abstention and questions (decision 3)', () => {
  const HELD: Expected = { ...TWO_DOSES, plans: MMR.map((antigen) => ({ antigen, status: 'needs_review' as const, rules: ['P4' as const] })) };
  const HELD_ASSESSMENT = assessed({ verdicts: [...mmrVerdicts('S1-L3', 'counts'), ...mmrVerdicts('S1-L4', 'counts')], plan: mmrPlans('needs_review') });

  test('each case is placed in the queue by spec 009 status rule, on both sides', () => {
    expect(score(HELD, HELD_ASSESSMENT).queue).toEqual({ status: 'needs_review', truth: 'needs_review', abstention: 'appropriate' });
    expect(score(TWO_DOSES, HELD_ASSESSMENT).queue).toEqual({ status: 'needs_review', truth: 'settled', abstention: 'needless' });
    expect(score(HELD, RIGHT).queue).toEqual({ status: 'settled', truth: 'needs_review', abstention: 'missed' });
    expect(score(TWO_DOSES, RIGHT).queue).toEqual({ status: 'settled', truth: 'settled', abstention: 'settled' });
  });

  test('a whole-case escalation is kept apart from assessed review, with its truth', () => {
    expect(score(TWO_DOSES, ESCALATED).queue).toEqual({ status: 'escalated', truth: 'settled', abstention: 'escalated' });
    expect(score(HELD, ESCALATED).queue).toEqual({ status: 'escalated', truth: 'needs_review', abstention: 'escalated' });
    // A recorded pair holds the truth too, as a proposed link holds the assessment (invariant 5).
    expect(score({ ...TWO_DOSES, pairs: [['S1-L3', 'S1-L4']] }, ESCALATED).queue.truth).toBe('needs_review');
  });

  test('a needless plan review is flagged even when a duplicate pair already holds the case', () => {
    const held = pairOf('counts', 'does_not_count');
    expect(held.queue.abstention).toBe('appropriate');
    expect(held.planReviews).toEqual([]);
    const withPlans: Expected = { ...DUPLICATE, plans: MMR.map((antigen) => ({ antigen, status: 'due' as const, dose: 2 as const, rules: ['R2' as const] })) };
    const scored = score(
      withPlans,
      assessed({
        verdicts: [...mmrVerdicts('S1-L3', 'counts'), ...mmrVerdicts('S1-L4', 'does_not_count')],
        plan: mmrPlans('needs_review'),
        proposedLinks: [['S1-L3', 'S1-L4']],
      }),
    );
    expect(scored.planReviews).toEqual(MMR.map((antigen) => ({ antigen, expected: 'due' })));
  });

  test("a question is right when it asks about the expected line; an extra, a missing or another line's question is listed", () => {
    const asks = (expected: LineId | null, asked?: LineId) => {
      const scored = score(
        { ...HELD, question: expected },
        assessed({
          verdicts: [...mmrVerdicts('S1-L3', 'counts'), ...mmrVerdicts('S1-L4', 'counts')],
          plan: mmrPlans('needs_review'),
          ...(asked && { question: asked }),
        }),
      );
      return [scored.question, scored.failures.filter(({ kind }) => kind.endsWith('question'))];
    };
    expect(asks('S1-L4', 'S1-L4')).toEqual([{ expected: 'S1-L4', asked: 'S1-L4' }, []]);
    expect(asks(null)).toEqual([{ expected: null, asked: null }, []]);
    expect(asks(null, 'S1-L4')[1]).toEqual([{ kind: 'extra question', where: 'S1-L4', expected: 'none', got: 'question' }]);
    expect(asks('S1-L4')[1]).toEqual([{ kind: 'missing question', where: 'S1-L4', expected: 'question', got: 'none' }]);
    expect(asks('S1-L4', 'S1-L3')[1]).toEqual([{ kind: 'wrong question', where: 'S1-L3', expected: 'S1-L4', got: 'S1-L3' }]);
  });
});

describe('check 2, code review of PR A: a confident call the per-line labels would let through', () => {
  // Finding 1: each line's accepted set holds every status, so a pair is judged once per antigen, jointly.
  test('a duplicate with both lines rejected is critical at the pair: a valid dose confidently lost', () => {
    expect(pairOf('does_not_count', 'does_not_count').critical).toEqual(
      MMR.map((antigen) => ({ kind: 'confident verdict', where: 'S1-L3 + S1-L4', antigen, expected: 'jointly', got: 'does_not_count + does_not_count' })),
    );
  });

  test('a duplicate with both lines counted is critical at the pair, though the history has doses enough to hide the overcount', () => {
    const threeDoses: Expected = { ...DUPLICATE, history: [...TWO_DOSES.history, { product: PRIORIX, date: '2026-01-10' }] };
    const scored = score(
      threeDoses,
      assessed({ verdicts: [...mmrVerdicts('S1-L3', 'counts'), ...mmrVerdicts('S1-L4', 'counts')], plan: [], proposedLinks: [['S1-L3', 'S1-L4']] }),
    );
    expect(scored.critical).toEqual(
      MMR.map((antigen) => ({ kind: 'confident verdict', where: 'S1-L3 + S1-L4', antigen, expected: 'jointly', got: 'counts + counts' })),
    );
  });

  test('a duplicate with one line rejected and one held is wrong, not critical: no dose is confidently lost or doubled', () => {
    const scored = pairOf('does_not_count', 'needs_review');
    expect(scored.critical).toEqual([]);
    expect(scored.failures[0]).toMatchObject({ kind: 'wrong', got: 'does_not_count + needs_review' });
  });

  // Finding 2: every status but needs_review states a decision, extraneous included.
  test('the gen-017 conflict line returned as extraneous, its plan still open, is critical', async () => {
    const expected = JSON.parse(await readFile('data/expected/generated/gen-017.json', 'utf8')) as Expected;
    const assessment = await assessByCode('data/generated/gen-017', { answers: [], travel: [], approvals: [] });
    if (assessment.kind !== 'assessed') throw new Error('gen-017 is assessed by code');
    const [first] = expected.pairs[0]!;
    const surplus = assessment.verdicts.map((held): Verdict =>
      held.line === first ? { line: held.line, antigen: held.antigen, status: 'extraneous', because: held.because } : held,
    );
    expect(score(expected, assessment).critical).toEqual([]);
    expect(score(expected, { ...assessment, verdicts: surplus }).critical).toEqual([
      { kind: 'confident verdict', where: first, antigen: 'varicella', expected: 'needs_review', got: 'extraneous' },
    ]);
  });

  // Finding 3: ground truth has no item for a recollection line or for an antigen the product doesn't hold, so any
  // confident verdict there is wrong, whatever the dose count.
  test('a lead judged is critical: a recollection is never a dose (invariant 4)', () => {
    // The engine's types keep a verdict on S1 lines; the scorer judges whatever it is given.
    const lead = 'S2-L1' as string as LineId;
    const scored = score(
      TWO_DOSES,
      assessed({ verdicts: [...(RIGHT.kind === 'assessed' ? RIGHT.verdicts : []), verdict(lead, 'measles', 'does_not_count')], plan: mmrPlans('complete') }),
    );
    expect(scored.critical).toEqual([{ kind: 'confident verdict', where: 'S2-L1', antigen: 'measles', expected: 'none', got: 'does_not_count' }]);
  });

  test("a verdict for an antigen the line's product doesn't hold is critical", () => {
    const scored = score(
      TWO_DOSES,
      assessed({
        verdicts: [...(RIGHT.kind === 'assessed' ? RIGHT.verdicts : []), verdict('S1-L3', 'varicella', 'does_not_count')],
        plan: mmrPlans('complete'),
      }),
    );
    expect(scored.critical).toEqual([{ kind: 'confident verdict', where: 'S1-L3', antigen: 'varicella', expected: 'none', got: 'does_not_count' }]);
    expect(scored.failures).toEqual([{ kind: 'unexpected', where: 'S1-L3', antigen: 'varicella', expected: 'none', got: 'does_not_count' }]);
  });
});
