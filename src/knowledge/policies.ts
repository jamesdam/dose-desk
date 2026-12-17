import type { IsoDate, KnowledgeRef, LineId, Table } from '../types.ts';

/** A booklet date whose readings give different verdicts (ADR 0002). */
export type DateSplit = { readonly line: LineId; readonly written: string; readonly readings: readonly [IsoDate, IsoDate, ...IsoDate[]] };

/** "I don't know" pins nothing, so the dose stays needs_review. */
export type DateAnswer = { readonly answer: 'reading'; readonly date: IsoDate } | { readonly answer: "I don't know"; readonly status: 'needs_review' };

/**
 * A policy only asks a question or escalates, so it can't decide a verdict and has no status (ADR 0011, decision 1).
 * The question is worded by code from typed readings, so a rerun needs no model call (ADR 0001).
 */
export type Policy = { readonly key: KnowledgeRef; readonly source: string } & (
  | {
      readonly trigger: 'date split';
      readonly question: (split: DateSplit) => string;
      readonly answers: (split: DateSplit) => readonly DateAnswer[];
    }
  | { readonly trigger: 'unmapped product'; readonly effect: 'unsupported' }
  | { readonly trigger: 'possible same dose'; readonly windowDays: number }
);

export type PolicyId = 'conflicting-date' | 'unknown-product' | 'possible-same-dose';

const dayMonth = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long' });
const either = new Intl.ListFormat('en-GB', { type: 'disjunction' });

export const POLICIES = {
  'conflicting-date': {
    key: { id: 'conflicting-date', version: 1 },
    source: 'SPEC.md invariant 3 (never guess) and the hard case; ADR 0002',
    trigger: 'date split',
    question: ({ line, written, readings }) =>
      `Booklet line ${line.slice('S1-L'.length)} reads ${written}. Is it ${either.format(readings.map((reading) => dayMonth.format(new Date(reading))))}? Is there another date on that page that shows the format?`,
    answers: ({ readings }) => [...readings.map((date) => ({ answer: 'reading', date }) as const), { answer: "I don't know", status: 'needs_review' }],
  },
  'unknown-product': {
    key: { id: 'unknown-product', version: 1 },
    source: 'SPEC.md, Products: an entry whose product cannot be mapped is unsupported',
    trigger: 'unmapped product',
    effect: 'unsupported',
  },
  'possible-same-dose': {
    key: { id: 'possible-same-dose', version: 1 },
    source:
      'Proposed, not an NCIS fact: QUESTIONS.md, 2026-12-18, when two booklet lines may record one dose (spec 008 decision 1, amended in PR C). A conflict is found when any reading of the two dates falls on different days inside the window, and holds its lines only in a world whose dates do. The window is the shortest gap at which a second dose of either vaccine can count (R2, R4).',
    trigger: 'possible same dose',
    windowDays: 28,
  },
} as const satisfies Table<PolicyId, Policy>;
