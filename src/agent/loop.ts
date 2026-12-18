import { generateText, stepCountIs, wrapLanguageModel, type LanguageModelMiddleware } from 'ai';
import type { Line, LineId, RecollectionLine } from '../types.ts';
import type { RunLog } from './log.ts';
import { Answer, toolsFor } from './tools.ts';

/** Invariant 10: tool calls one case may run. */
const BUDGET = 8;

const SYSTEM = [
  'You read a childhood vaccination record for a nurse. Each line starts with its source and line number, as S1-L3.',
  'S1 is the booklet. S2, when present, is what a parent recalls: it is never a recorded dose.',
  'The tools are queries over the record and the knowledge table; use them as you need, then answer.',
  'A pointer is {"source": "S1" or "S2", "line": <number>, "text": <the line exactly as written>}.',
  'You have 8 tool calls in all, `answer` included; most records need two or three, one at a time.',
  'Finish by calling `answer` with the JSON.',
  'Give one entry for every booklet line that records a vaccine dose, and one lead for every recalled dose to follow up.',
  'List pairs of entries that may be the same dose. If the record cannot be read safely, call escalate.',
].join('\n');

export type LoopOutcome =
  | { readonly kind: 'answer'; readonly final: unknown }
  | { readonly kind: 'escalated'; readonly reason: 'step_budget' | 'answer_unreadable' }
  | { readonly kind: 'escalated'; readonly reason: 'agent_escalated'; readonly commentary: string; readonly lines: readonly LineId[] };

type Model = Parameters<typeof wrapLanguageModel>[0]['model'];

/**
 * The agent's one loop (ADR 0009) over the case's masked lines. Tool calls are counted as each response arrives, before
 * the SDK validates or runs them, so invalid calls count too; calls past the budget are dropped unrun, and the loop
 * stops. Model calls are bounded as well, in case a model never stops.
 */
export async function investigate(model: Model, lines: readonly (Line | RecollectionLine)[], log: RunLog): Promise<LoopOutcome> {
  let requested = 0;
  // Each turn's answer calls as given, read before the SDK validates them, so an invalid one still ends the loop.
  const answers: { readonly input: string; readonly alone: boolean }[] = [];
  // The SDK swallows an error thrown from onStepFinish, so a line the log refuses is kept here, stops the loop, and is
  // thrown once generateText returns: the run ends with no answer.
  let refused: unknown;
  const budget: LanguageModelMiddleware = {
    specificationVersion: 'v4',
    wrapGenerate: async ({ doGenerate }) => {
      const response = await doGenerate();
      const calls = response.content.filter((part) => part.type === 'tool-call');
      for (const call of calls) if (call.toolName === 'answer') answers.push({ input: call.input, alone: calls.length === 1 });
      const content = response.content.filter((part) => {
        if (part.type !== 'tool-call' || ++requested <= BUDGET) return true;
        log({ event: 'tool_call', tool: part.toolName, input: part.input, error: 'over_budget' });
        return false;
      });
      return { ...response, content };
    },
  };
  const { steps } = await generateText({
    model: wrapLanguageModel({ model, middleware: budget }),
    system: SYSTEM,
    prompt: lines.map((line) => `${line.id}\t${line.text}`).join('\n'),
    tools: toolsFor(lines),
    stopWhen: [stepCountIs(BUDGET + 1), () => requested > BUDGET, () => refused !== undefined, () => answers.length > 0],
    // Every call is logged with its result or why it has none. Escalate ends the loop without one, and
    // requestClarification is seen only here.
    onStepFinish: ({ toolCalls, toolResults, content }) => {
      for (const call of toolCalls) {
        const result = toolResults.find((candidate) => candidate.toolCallId === call.toolCallId);
        // An unknown tool, invalid input or a failed query: logged by a fixed word, as the error text could quote input.
        const failed = content.some((part) => part.type === 'tool-error' && part.toolCallId === call.toolCallId);
        try {
          log({
            event: 'tool_call',
            tool: call.toolName,
            input: call.input,
            ...(result && { output: result.output }),
            ...(failed && { error: 'failed' as const }),
          });
        } catch (error) {
          refused ??= error;
        }
      }
    },
  });
  if (refused !== undefined) throw refused;
  // The budget comes first: a reply that crossed it ends the case there, whatever else it asked for.
  if (requested > BUDGET) return { kind: 'escalated', reason: 'step_budget' };
  // Any answer ends the case: one, alone in its turn and strictly parsed, is the answer; anything else is unreadable.
  if (answers.length > 0) {
    const [only] = answers;
    const final = answers.length === 1 && only!.alone ? answerIn(only!.input) : undefined;
    return final ? { kind: 'answer', final } : { kind: 'escalated', reason: 'answer_unreadable' };
  }
  const escalation = steps.flatMap((step) => step.staticToolCalls).find((call) => call.toolName === 'escalate');
  if (escalation) {
    // The model's ids are claims: only the booklet's own lines reach the assessment, in booklet order, once each.
    const named = new Set<string>(escalation.input.lines);
    return {
      kind: 'escalated',
      reason: 'agent_escalated',
      commentary: escalation.input.reason,
      lines: lines.flatMap((line) => (isBookletLine(line) && named.has(line.id) ? [line.id] : [])),
    };
  }
  // Still calling tools when the model-call bound stopped it.
  if (steps.at(-1)?.finishReason === 'tool-calls') return { kind: 'escalated', reason: 'step_budget' };
  // A reply with no answer call: text is never read as the answer.
  return { kind: 'escalated', reason: 'answer_unreadable' };
}

const isBookletLine = (line: Line | RecollectionLine): line is Line => line.id.startsWith('S1-');

/** The answer call's input as given, or undefined when it isn't that JSON: fenced, prose, empty or of another shape. */
function answerIn(input: string) {
  try {
    return Answer.safeParse(JSON.parse(input)).data;
  } catch {
    return undefined;
  }
}
