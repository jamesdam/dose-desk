import { MockLanguageModelV4 } from 'ai/test';
import { expect, test } from 'vitest';
import type { LogEvent } from '../../src/agent/log.ts';
import { investigate } from '../../src/agent/loop.ts';
import { IdentityLeak } from '../../src/agent/mask.ts';
import { bookletLines } from '../../src/data/booklet.ts';

const lines = bookletLines('Immunisation record\nMMR Priorix 11 Feb 2025\n');
const usage = {
  inputTokens: { total: 1, noCache: undefined, cacheRead: undefined, cacheWrite: undefined },
  outputTokens: { total: 1, text: undefined, reasoning: undefined },
};
const call = (toolName: string, input = {}) => ({ type: 'tool-call' as const, toolCallId: crypto.randomUUID(), toolName, input: JSON.stringify(input) });
/** The final answer as the model gives it: an `answer` call whose arguments are the JSON text given. */
const answer = (input: string) => ({ type: 'tool-call' as const, toolCallId: crypto.randomUUID(), toolName: 'answer', input });
const EMPTY = answer('{"entries": []}');
const responding = (content: unknown[]) => ({
  content,
  finishReason: { unified: content.some((part) => (part as { type: string }).type === 'tool-call') ? 'tool-calls' : 'stop', raw: undefined },
  usage,
  warnings: [],
});

/** A mock model answering each call with the next response; the last one repeats. */
function scripted(...responses: unknown[][]) {
  let next = 0;
  return new MockLanguageModelV4({ doGenerate: async () => responding(responses[Math.min(next++, responses.length - 1)]!) as never });
}

/** A log that keeps every event, so a test sees each call that ran (logged with its output) in every step. */
function collecting() {
  const events: LogEvent[] = [];
  return { events, log: (event: LogEvent) => events.push(event), ran: () => events.filter((event) => event.event === 'tool_call' && 'output' in event).length };
}

// Spec 005 check 6 (invariant 10): calls are counted from each response, before validation, so invalid calls count.
test('nine invalid calls escalate step_budget at the ninth', async () => {
  const model = scripted([call('noSuchTool')]);
  expect(await investigate(model, lines, () => {})).toEqual({ kind: 'escalated', reason: 'step_budget' });
  expect(model.doGenerateCalls).toHaveLength(9);
});

test('a batch that crosses the limit runs the calls up to the eighth and none after', async () => {
  const batch = Array.from({ length: 5 }, () => call('getPatientRecords'));
  const model = scripted(batch, batch, [EMPTY]);
  const { log, ran } = collecting();
  expect(await investigate(model, lines, log)).toEqual({ kind: 'escalated', reason: 'step_budget' });
  expect(model.doGenerateCalls).toHaveLength(2);
  expect(ran()).toBe(8);
  const final = await investigate(scripted(batch, batch.slice(0, 2), [EMPTY]), lines, () => {});
  expect(final).toEqual({ kind: 'answer', final: { entries: [] } });
});

test('a model that never stops calling is stopped after eight calls have run', async () => {
  const model = scripted([call('readBooklet', { source: 'S1' })]);
  const { log, ran } = collecting();
  expect(await investigate(model, lines, log)).toEqual({ kind: 'escalated', reason: 'step_budget' });
  expect(model.doGenerateCalls).toHaveLength(9);
  expect(ran()).toBe(8);
});

// Spec 012 check 4, rule 5: escalate ends the loop with its reason and the lines it names.
test('escalate ends the loop with its reason and lines', async () => {
  const escalating = scripted([call('escalate', { reason: 'two booklets disagree', lines: ['S1-L2'] })]);
  expect(await investigate(escalating, lines, () => {})).toEqual({
    kind: 'escalated',
    reason: 'agent_escalated',
    commentary: 'two booklets disagree',
    lines: ['S1-L2'],
  });
});

// PR B review B2: escalate's line ids come from the model, so only ids of the case's lines reach the assessment,
// de-duplicated and sorted like verified pointers.
test("escalate keeps only the case's line ids, de-duplicated and sorted", async () => {
  const escalating = scripted([call('escalate', { reason: 'unclear', lines: ['S1-L999', 'S1-L2', 'S1-L1', 'S1-L2'] })]);
  expect(await investigate(escalating, lines, () => {})).toEqual({
    kind: 'escalated',
    reason: 'agent_escalated',
    commentary: 'unclear',
    lines: ['S1-L1', 'S1-L2'],
  });
});

// Spec 012 check 4, rule 1: the budget comes first, `answer` counted with every other call.
test('seven queries then answer is within the budget', async () => {
  const model = scripted(
    Array.from({ length: 7 }, () => call('getPatientRecords')),
    [EMPTY],
  );
  expect(await investigate(model, lines, () => {})).toEqual({ kind: 'answer', final: { entries: [] } });
});

test('a turn that crosses the budget with answer in it escalates step_budget', async () => {
  const model = scripted(
    Array.from({ length: 7 }, () => call('getPatientRecords')),
    [call('getPatientRecords'), EMPTY],
  );
  expect(await investigate(model, lines, () => {})).toEqual({ kind: 'escalated', reason: 'step_budget' });
});

// Rule 2: any answer ends the loop, readable or not, with no retry.
test('an answer call ends the loop, even an unreadable one', async () => {
  const model = scripted([answer('not JSON')], [EMPTY]);
  expect(await investigate(model, lines, () => {})).toEqual({ kind: 'escalated', reason: 'answer_unreadable' });
  expect(model.doGenerateCalls).toHaveLength(1);
});

// Rule 3: exactly one answer, alone among the turn's tool calls, strictly parsed; prose beside it is ignored.
test('one answer alone is accepted, prose beside it ignored', async () => {
  const model = scripted([{ type: 'text', text: 'Here is the record.' }, answer('{"entries": [], "narrative": "Nothing recorded."}')]);
  expect(await investigate(model, lines, () => {})).toEqual({ kind: 'answer', final: { entries: [], narrative: 'Nothing recorded.' } });
});

// Rule 4: anything else at the end is answer_unreadable, with no retry or repair.
test.each([
  ['two answer calls', [EMPTY, EMPTY]],
  ['answer beside another tool', [call('getPatientRecords'), EMPTY]],
  ['answer beside escalate', [call('escalate', { reason: 'unclear', lines: [] }), EMPTY]],
  ['a final reply with text and no answer', [{ type: 'text', text: '{"entries": []}' }]],
])('%s escalates answer_unreadable', async (_kind, turn) => {
  expect(await investigate(scripted(turn), lines, () => {})).toEqual({ kind: 'escalated', reason: 'answer_unreadable' });
});

// PR B review B3: an answer that isn't the JSON asked for escalates with a fixed reason; nothing repairs it.
test.each([
  ['fenced JSON', '```json\n{"entries": []}\n```'],
  ['prose', 'Two MMR doses are recorded.'],
  ['an empty reply', ''],
  ['entries that are not pointers', '{"entries": "none"}'],
  ['a pointer of the wrong shape', '{"entries": [{"source": "S1", "line": "3"}]}'],
  ['a possible duplicate that is not a pair', '{"entries": [], "possibleDuplicates": [["S1-L3"]]}'],
  ['a possible duplicate that is not two line ids', '{"entries": [], "possibleDuplicates": [["S1-L3", 4]]}'],
  ['possible duplicates that are not a list', '{"entries": [], "possibleDuplicates": "S1-L3 S1-L4"}'],
  ['a narrative that is not text', '{"entries": [], "narrative": 3}'],
])('%s as the answer escalates answer_unreadable', async (_kind, input) => {
  expect(await investigate(scripted([answer(input)]), lines, () => {})).toEqual({ kind: 'escalated', reason: 'answer_unreadable' });
});

// PR B verification, defect 2: a reply that escalates and also asks for a ninth call has crossed the budget, and the
// budget decides the outcome.
test('escalate among the first eight calls of a batch that crosses the limit ends in step_budget', async () => {
  const batch = [call('escalate', { reason: 'unclear', lines: ['S1-L2'] }), ...Array.from({ length: 10 }, () => call('getPatientRecords'))];
  const { log, ran } = collecting();
  expect(await investigate(scripted(batch), lines, log)).toEqual({ kind: 'escalated', reason: 'step_budget' });
  expect(ran()).toBe(7);
});

// Run-log PR review L2: a call that failed is logged with a fixed reason, and so is each call the budget dropped.
test('failed and budget-dropped calls are logged with a fixed reason', async () => {
  const failing = [call('noSuchTool'), call('readBooklet', { source: 'S9' }), call('compareEvidence', { first: 'S1-L1', second: 'S1-L99' })];
  const batch = Array.from({ length: 6 }, () => call('getPatientRecords'));
  const { events, log } = collecting();
  await investigate(scripted(failing, batch), lines, log);
  const calls = events.filter((event) => event.event === 'tool_call');
  expect(calls.slice(0, 3).map((event) => [event.tool, 'error' in event && event.error])).toEqual([
    ['noSuchTool', 'failed'],
    ['readBooklet', 'failed'],
    ['compareEvidence', 'failed'],
  ]);
  expect(calls.filter((event) => 'error' in event && event.error === 'over_budget')).toHaveLength(1);
  expect(calls).toHaveLength(9);
});

// Run-log PR re-review R2: a tool_call line the log refuses stops the run with no answer, even from the last step,
// whose output no further request would carry to the outbound scan.
const refusingToolCalls = (event: LogEvent) => {
  if (event.event === 'tool_call' && event.tool === 'getPatientRecords') throw new IdentityLeak('log line');
};

test('a refused tool_call line stops the loop before the next model call', async () => {
  const model = scripted([call('getPatientRecords')], [EMPTY]);
  await expect(investigate(model, lines, refusingToolCalls)).rejects.toThrow(IdentityLeak);
  expect(model.doGenerateCalls).toHaveLength(1);
});

test('a refused tool_call line in the last step still ends the run with no answer', async () => {
  const model = scripted([call('getPatientRecords'), call('escalate', { reason: 'unclear', lines: ['S1-L2'] })]);
  await expect(investigate(model, lines, refusingToolCalls)).rejects.toThrow(IdentityLeak);
});

// PR A2 review finding 1: the call count alone is the budget, so a text-only reply whose finish reason claims tool
// calls is one turn with no answer, not an overrun.
test('a text-only reply whose finish reason says tool-calls escalates answer_unreadable after one turn', async () => {
  const response = { ...responding([{ type: 'text', text: '{"entries": []}' }]), finishReason: { unified: 'tool-calls', raw: undefined } };
  const model = new MockLanguageModelV4({ doGenerate: async () => response as never });
  expect(await investigate(model, lines, () => {})).toEqual({ kind: 'escalated', reason: 'answer_unreadable' });
  expect(model.doGenerateCalls).toHaveLength(1);
});
