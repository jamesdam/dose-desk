import { readFile } from 'node:fs/promises';
import { z } from 'zod';

// Spec 012 check 8: a recording set's summary, written once from the recording run's logs. Replay has no latency, so
// the summary is the one place latency and price are kept; its counts are checked against the replay before use.

const SUMMARY = z.object({
  label: z.enum(['small', 'mid', 'large']),
  measured: z.string(),
  price: z.object({
    currency: z.literal('USD'),
    unit: z.literal('per million tokens'),
    input: z.number().positive(),
    output: z.number().positive(),
    readOn: z.iso.date(),
    kind: z.literal('list price'),
  }),
  cases: z.number().int().positive(),
  calls: z.number().int().positive(),
  latencyMsPerCase: z.object({ median: z.number().nonnegative(), p90: z.number().nonnegative(), method: z.string() }),
});
export type Summary = z.infer<typeof SUMMARY>;

/** A recording set's summary, checked where it is read: a file of another shape fails, naming itself. */
export async function readSummary(path: string): Promise<Summary> {
  const checked = SUMMARY.safeParse(JSON.parse(await readFile(path, 'utf8')));
  if (!checked.success) throw new Error(`${path} is not a recording summary: ${z.prettifyError(checked.error)}`);
  return checked.data;
}

/** What the replay did: its label, the cases it ran, and each replayed call's usage as its run log holds it. */
export type Replayed = { readonly label: string; readonly cases: number; readonly usage: readonly unknown[] };

const USAGE = z.object({ inputTokens: z.object({ total: z.number() }), outputTokens: z.object({ total: z.number() }) });

/** The replay's calls, tokens and list-price cost, once the summary's label and counts agree with it and every call has usage. */
export function checkSummary(summary: Summary, replayed: Replayed) {
  if (summary.label !== replayed.label) throw new Error(`The summary's label ${summary.label} is not the replay's ${replayed.label}`);
  if (summary.cases !== replayed.cases) throw new Error(`The summary has ${summary.cases} cases; the replay ran ${replayed.cases}`);
  if (summary.calls !== replayed.usage.length) throw new Error(`The summary has ${summary.calls} calls; the replay made ${replayed.usage.length}`);
  let input = 0;
  let output = 0;
  for (const [at, usage] of replayed.usage.entries()) {
    const checked = USAGE.safeParse(usage);
    if (!checked.success) throw new Error(`Replayed call ${at + 1} has no usage`);
    input += checked.data.inputTokens.total;
    output += checked.data.outputTokens.total;
  }
  const cost = (input * summary.price.input + output * summary.price.output) / 1_000_000;
  return { calls: replayed.usage.length, input, output, cost };
}
