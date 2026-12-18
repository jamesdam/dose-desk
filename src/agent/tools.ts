import { tool } from 'ai';
import { z } from 'zod';
import { writtenDates } from '../data/dates.ts';
import { aliasesIn, PRODUCTS } from '../knowledge/products.ts';
import { RULES } from '../knowledge/rules.ts';
import { possibleSameDose } from '../decide/links.ts';
import { readEntry } from '../decide/verify.ts';
import type { Line, LineId, RecollectionLine } from '../types.ts';

const lineId = z.string().regex(/^S1-L[1-9]\d*$/);

const Pointer = z.looseObject({ source: z.enum(['S1', 'S2']), line: z.number().int(), text: z.string() });

/** The final JSON asked for: pointers and a narrative, any other field kept for verify to check or ignore. */
export const Answer = z.looseObject({
  entries: z.array(Pointer),
  leads: z.array(Pointer).optional(),
  possibleDuplicates: z.array(z.tuple([z.string(), z.string()])).optional(),
  narrative: z.string().optional(),
});
const DAY_MS = 86_400_000;

/**
 * The agent's tools (spec 005, decision 2): queries over the case's masked lines and code-read facts. None takes a
 * path or changes anything; pointers leave the agent only in its final JSON, which code verifies.
 */
export function toolsFor(lines: readonly (Line | RecollectionLine)[]) {
  const linesOf = (source: 'S1' | 'S2') => lines.filter((line) => line.id.startsWith(`${source}-`));
  const textOf = (id: string) => {
    const line = linesOf('S1').find((candidate) => candidate.id === id);
    if (!line) throw new Error(`No line ${id} in S1`);
    return line.text;
  };
  const aliases = (text: string) =>
    aliasesIn(text).map((alias) => ({ alias: alias.key, status: alias.status, product: alias.product, antigens: PRODUCTS[alias.product.id].antigens }));
  const readings = (id: string) => writtenDates(textOf(id)).flatMap((date) => date.readings);
  const read = (id: string) => ({ line: id, products: aliasesIn(textOf(id)).map((alias) => alias.product.id), readings: readings(id) });

  return {
    getPatientRecords: tool({
      description: "The case's sources: id, kind and line count.",
      inputSchema: z.object({}),
      execute: async () => [
        { source: 'S1', kind: 'booklet', lines: linesOf('S1').length },
        ...(linesOf('S2').length > 0 ? [{ source: 'S2', kind: 'recollection', lines: linesOf('S2').length }] : []),
      ],
    }),
    readBooklet: tool({
      description: 'The masked lines of a source, each with its id.',
      inputSchema: z.object({ source: z.enum(['S1', 'S2']) }),
      execute: async ({ source }) => linesOf(source).map(({ id, text }) => ({ line: id, text })),
    }),
    resolveAlias: tool({
      description: 'Each product alias written in the text: its status, product and antigens.',
      inputSchema: z.object({ text: z.string() }),
      execute: async ({ text }) => aliases(text),
    }),
    findPossibleDuplicates: tool({
      description: 'Pairs among the given lines whose products share an antigen and whose dates share a reading. For review only.',
      inputSchema: z.object({ lines: z.array(lineId) }),
      // The engine's own predicate (spec 008 decision 1), so the model is shown the pairs code would propose.
      execute: async ({ lines: ids }) =>
        possibleSameDose([...new Set(ids)].flatMap((id) => readEntry({ id: id as LineId, text: textOf(id) }) ?? [])).duplicates.map((lines) => ({
          lines,
          shared: readings(lines[0]).filter((reading) => readings(lines[1]).includes(reading)),
        })),
    }),
    compareEvidence: tool({
      description: "Two lines' products and date readings, and the days between each pair of readings.",
      inputSchema: z.object({ first: lineId, second: lineId }),
      execute: async ({ first, second }) => ({
        first: read(first),
        second: read(second),
        days: readings(first).flatMap((from) => readings(second).map((to) => (Date.parse(to) - Date.parse(from)) / DAY_MS)),
      }),
    }),
    evaluateSchedule: tool({
      description: 'The schedule rules: ids, versions, statuses and threshold wording. Verdicts are for code alone.',
      inputSchema: z.object({}),
      execute: async () =>
        Object.values(RULES).map((rule) => ({
          rule: rule.key.id,
          version: rule.key.version,
          status: rule.status,
          ...('thresholdText' in rule && { thresholds: rule.thresholdText }),
        })),
    }),
    requestClarification: tool({
      description: 'Note a line a person should clarify. Acknowledged and logged; it asks nothing.',
      inputSchema: z.object({ line: lineId, reason: z.string() }),
      execute: async () => ({ acknowledged: true }),
    }),
    // No execute: calling it ends the loop, and the case escalates with the reason.
    escalate: tool({
      description: 'Only when the record cannot be read safely. Never to say the record is fine: to finish, call `answer`.',
      inputSchema: z.object({ reason: z.string(), lines: z.array(lineId) }),
    }),
    // No execute: the loop ends on it and reads its input with the strict parse (spec 012, decision 2a).
    answer: tool({
      description: 'The final answer, called once and alone, ending the case.',
      inputSchema: Answer,
    }),
  };
}
