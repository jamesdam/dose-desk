# 005. Agent boundary: tools, masking, budget, run log

- **Issue:** #6 · **Critical:** yes · **Invariants:** 4, 5, 7, 8, 10, 11 (and 1, 9, 12 kept) · **ADRs:** 0001, 0007, 0008, 0009, 0011
- **Approved:** coordinator, delegated by project owner, 2026-12-18. Decisions: 1a (exact pins), 2a, 3a, 4a.

## Decisions for the human

1. **Dependencies for ADR 0009's loop.**
   - (a) Three packages, pinned exactly like the project's other tools, because hand-authored recordings follow the SDK's response shape and tool schemas come from `zod`'s JSON Schema output:
     - `ai` 7.1.7: the provider-agnostic SDK ADR 0009 names. Apache-2.0, from github.com/vercel/ai.
     - `@ai-sdk/openai-compatible` 3.0.106: the one provider adapter, for any compatible endpoint whose URL is set in `.env`. Apache-2.0, same repository.
     - `zod` 4.6.7: the SDK's peer dependency, also used to validate tool inputs. MIT.
   - (b) As (a), with one vendor's own adapter instead.
   - (c) No SDK: a hand-written `fetch` client, superseding ADR 0009.
   - **Recommend (a):** the fewest packages that keep the provider configurable. The SDK ships the mock model (`ai/test`), `wrapLanguageModel` and `stepCountIs`, so none of these is hand-written.
2. **What the model may see from code's tools.** (a) Only what code has already read: masked lines, parsed date readings, knowledge entries and rule wording; never a verdict, plan or question. (b) The full assessment. **Recommend (a):** ARCHITECTURE.md keeps verdicts out of the agent box, and the model's text stays labelled commentary (invariant 2).
3. **How a recollection is known** (invariant 4). (a) The case declares each source's kind by its file: `booklet.txt` is S1 (documentary) and `parent.txt` is S2 (recollection). The kind alone decides entry or lead. (b) The model labels recollections. **Recommend (a):** code decides and the model only points (ADR 0001).
4. **Masking step 2 without a sourced checksum.** (a) Mask every NRIC/FIN-shaped token, valid checksum or not, and amend ADR 0007, SPEC.md invariant 7 and ARCHITECTURE.md. (b) Mask checksum-valid tokens only, citing a checksum source. **Recommend (a):** over-masking only hides text from the model, because code reads the original lines.

## Outcome and checks

The agent runs as one bounded, masked, logged tool loop, replayed by default. It hands code pointers only through its final JSON, and code alone decides what is a dose, a lead or a proposed link.

**Order of every model call:** mask (steps 1 and 2), leak scan (step 3), hash, then the replay lookup or the call, then the log. Masking and the scan run in every mode, replay included. The hash is ADR 0008's: model id, system prompt, tool names and input schemas, and messages, taken from the masked request, not from the SDK's whole call options.

| # | PR | Acceptance check |
| --- | --- | --- |
| 1 | A | **Three masking steps on every outbound message** (system prompt, user text, tool results; invariant 7).<br>• Step 1 removes each identity value exactly.<br>• Step 2 removes NRIC/FIN-shaped tokens (decision 4): case-insensitive, with optional spaces or hyphens between the letter, the seven digits and the letter, and no word boundary, so `ID:T0000001A`, `IDT0000001A`, `t0000001a` and `T-0000001-A` are all masked.<br>• Step 3 is strictly wider than step 1. It compares with every non-alphanumeric character removed from both sides, ignoring case, and scans for each name token as well as the full name.<br>With the SDK's mock model, the planted values `Marchetti, Leo`, `LEO` and `L E O MARCHETTI` (identity `Leo Marchetti`) each block the call. The mock records zero calls, and the case escalates `identity_leak`; the escalation and its error text don't carry the value. |
| 2 | A | **Modes** (ADR 0008).<br>• `DOSE_DESK_MODE` is `replay` (default), `record` or `live`. Replay looks up each call by its hash; a missing recording throws, naming the hash, and is never a live call.<br>• Record and live without `DOSE_DESK_API_KEY` fail before any network use.<br>• `model.ts` always passes a model object, never a string id: in `ai` 7.1.7 a string id resolves through a default hosted gateway, a network path. In replay the adapter is not constructed.<br>• One offline test goes through the adapter's `fetch` option with a stub: record writes a recording, replay reads it back, and the HTTP body the stub received holds no identity value. |
| 3 | A | **`.env` never reaches tests.**<br>• `.env` is loaded only by the script, `"cli": "node --env-file-if-exists=.env src/cli.ts"`, never in code. Tests spawn `node src/cli.ts` without the flag.<br>• A test writes a temporary `.env` selecting `live` with a key into the working directory: a spawned replay run is unchanged.<br>• The test setup also makes `fetch` throw in-process. `.env.example` uses neutral placeholders for the model id and URL. |
| 4 | A | **Model calls logged** (invariant 11). One JSON-lines file per run, in the directory `--runs <dir>` names (default `runs/`, git-ignored; tests use a temporary directory). Each call's line holds the request as sent (after masking), mode, hash, model id, latency and token use. A blocked request is never written. Escalated and failed runs (leak block, missing recording) are logged too. A test scans every line of the whole file for the case's identity values, and the same scan runs over the committed `data/cases/*/recordings/` against each case's `identity.json`. |
| 5 | B | **Tools are queries** (table below), each with a `zod` input schema, and none affects the assessment. No tool takes a path; sources are named `S1` or `S2` (invariant 8). A test asserts that no file under `src/` names `data/expected`. |
| 6 | B | **Step budget 8** (invariant 10). Tool calls are counted from each model response, before validation and execution, so invalid calls count. The first eight tool calls run. A ninth requested call, alone or in a batch, is not executed, and the case escalates `step_budget`. Model calls are bounded too (`stopWhen: stepCountIs(9)`), so a model naming unknown tools also stops. Tests: nine invalid calls; one batch that crosses the limit (calls up to the eighth run, the rest don't); a model that never stops calling. |
| 7 | B | **Run log complete** (invariant 11): inputs (case, booklet hash, child, answers, travel, the full approval set as submitted), each tool call and result, knowledge versions, and the assessment's kind and verdict statuses. The identity scan of check 4 reruns over tool calls, tool results, the `escalate` reason and the narrative. `requestClarification` appears here only. |
| B-F1 | B | PR B review B1: the step-budget tests count what ran from a collecting log (one `tool_call` line with output per executed call), so a ninth call running or a crossing batch dropped whole fails them; the loop logs each call it ran (`src/agent/loop.ts`, `src/agent/log.ts`, `test/invariants/step-budget.test.ts`) | B2 | `expected +0 to be 8` (twice). Mutants: dropping none gives `expected 10 to be 8` and `expected 9 to be 8`; dropping the crossing batch whole gives `expected 5 to be 8`. | [x] |
| B-F2 | B | PR B review B2: `escalate`'s line ids are kept only where they name a line of the case, once each in booklet order, so an unknown id never reaches the assessment (`src/agent/loop.ts`, `test/invariants/step-budget.test.ts`) | B2 | `expected { kind: 'escalated', …(3) } to deeply equal { kind: 'escalated', …(3) }` (`S1-L999` and the repeat passed through). | [x] |
| B-F3 | B | PR B review B3: a final answer that isn't the JSON asked for (fenced, prose, empty, entries that aren't pointers) escalates `answer_unreadable` instead of crashing; nothing strips or repairs it (`src/agent/loop.ts`, `src/types.ts`, `test/invariants/step-budget.test.ts`) | B2 | `Error: The model did not end with a JSON answer` (fenced, prose, empty) and `expected { kind: 'answer', …(1) } to deeply equal { kind: 'escalated', …(1) }` (wrong shapes). | [x] |
| B-F4 | B | PR B verification, defect 2: the budget is checked before an `escalate` call, so a reply that escalates and also asks for a ninth call ends in `step_budget` (`src/agent/loop.ts`, `test/invariants/step-budget.test.ts`) | B2 | `expected { kind: 'escalated', …(3) } to deeply equal { kind: 'escalated', …(1) }` (`agent_escalated` won). | [x] |
| L-F1 | B | Run-log PR review L1: a run that fails after the model step writes one `run_failed` line with a fixed reason, and none of the error's text, before the error propagates; a non-JSON answer is logged as an `answer_unreadable` escalation (`src/run.ts`, `src/agent/log.ts`, `test/invariants/run-logged.test.ts`) | B3 | `expected [ 'run_started', 'model_call' ] to deeply equal [ 'run_started', 'model_call', …(1) ]` (an answer naming no entry). The non-JSON case passes from B-F3. | [x] |
| L-F2 | B | Run-log PR review L2: a tool call that failed (unknown tool, invalid input, failed query) is logged with `error: failed`, and each call the budget dropped with `error: over_budget` (`src/agent/loop.ts`, `src/agent/log.ts`, `test/invariants/step-budget.test.ts`) | B2 | `expected [ [ 'noSuchTool', false ], …(2) ] to deeply equal [ [ 'noSuchTool', 'failed' ], …(2) ]` | [x] |
| L-F3 | B | PR B verification, defect 1: every log line passes the PR A leak scan before it is written, since approvals, answers and travel are user input; a line that leaks is replaced by `{event: redacted, of}` and the run fails closed, its `run_failed` line still written (`src/agent/log.ts`, `src/agent/mask.ts`, `src/run.ts`, `test/invariants/run-logged.test.ts`) | B3 | `expected +0 not to be +0` (the run with the synthetic name in an approval basis succeeded and wrote it to `run_started`). | [x] |
| L-F4 | B | Run-log PR re-review R1: the log scan covers only values from outside code (the case name, answers, travel and approvals, the masked request, tool names, inputs and outputs, the narrative), not field names, knowledge keys or statuses, so a patient named `Ella Ting` assesses and logs as any other while an approval basis still fails closed (`src/agent/log.ts`, `test/invariants/run-logged.test.ts`) | B3 | `expected '' to be '{\n  "kind": "assessed", …'` (`run_finished` redacted for `rubella` and `conflicting-date`). | [x] |
| L-F5 | B | Run-log PR re-review R2: the SDK swallows a throw from `onStepFinish`, so the loop keeps a refused `tool_call` line, stops on it, and throws it once `generateText` returns; the run ends with no answer, also when the line comes from the last step (`src/agent/loop.ts`, `test/invariants/step-budget.test.ts`) | B2 | `promise resolved "{ kind: 'answer', …(1) }" instead of rejecting` and `promise resolved "{ kind: 'escalated', …(3) }" instead of rejecting` (last step). | [x] |
| L-F6 | B | Run-log PR re-review 2, R3: in `run_started` the log scan covers only free text from outside code, the case name and each approval's basis, so a patient named `Sim` assesses with an approval (`simulated`) and an answer, while an identity value in a basis still fails closed (`src/agent/log.ts`, `test/invariants/run-logged.test.ts`) | B3 | `expected 1 to be +0` (the `Sim Marchetti` run exited 1). | [x] |
| 8 | B | **Replay keeps the demos.** `hard-01` and `routine-01` replay through the loop from re-authored recordings, with stdout byte-identical to `main`. `src/agent/replay.ts`, `src/agent/request.ts` and their tests are removed. |
| 9 | C | **Recollection → lead** (invariant 4, decision 3). The source's kind alone decides, whichever array a pointer arrived in. Tested in `recollection-not-dose` with a new synthetic case `lead-01` (a booklet and a `parent.txt`):<br>1. Any verified pointer into S2 is a lead; any into S1 is an entry candidate.<br>2. A `leads` pointer into S1 never covers its line, so `coverage_gap` still escalates.<br>3. An S2 line with a sign of a dose (`mayRecordDose`) that the model didn't point at is listed as a lead by code.<br>4. The assessment without `leads` is byte-identical to the same case with no `parent.txt`.<br>`Entry.line` stays `S1-L${number}` and a lead's line is `S2-L${number}`, so a lead can't be built as an entry. A lead is a line reference, not copied text (ADR 0011). Answers and `--travel` naming an S2 line are rejected at the boundary. |
| 10 | C | **Duplicates → proposals** (invariant 5). A pair counts only when the final JSON names it. Code verifies it as two different verified S1 entries, de-duplicated and sorted, so order and repetition can't change the bytes. It is listed under `proposedLinks`, nothing is merged, and every verdict and the plan are unchanged with or without it. |

**Tools** (names from ARCHITECTURE.md; queries only, returning masked text and code-read facts, decision 2):

| Tool | Input | Returns |
| --- | --- | --- |
| `getPatientRecords` | none | the case's sources: id, kind, line count |
| `readBooklet` | `source` | that source's masked lines, `Sn-Lm` and text |
| `resolveAlias` | `text` | each whole-word alias in it: status, product and antigens, from the knowledge table |
| `findPossibleDuplicates` | `lines` | candidate pairs among them with the same antigens and a shared date reading; shown to the model only |
| `compareEvidence` | two line ids | each line's products, date readings and the days between readings |
| `evaluateSchedule` | none | rule ids, versions, statuses and threshold wording; no verdict |
| `requestClarification` | line id, reason | an acknowledgement; logged only, and code's question policy still writes the only question |
| `escalate` | reason, line ids | ends the loop; the case escalates `agent_escalated`, with the reason as commentary |

Pointers leave the agent box only in the final JSON (`entries`, `leads`, `possibleDuplicates`, `narrative`), which `verify` checks as today. The loop also ends at `escalate` or the budget.

## Plan

- **Approach:**
  - `src/agent/mask.ts` holds the three steps.
  - `src/agent/model.ts` returns an SDK model object per mode. Replay wraps a recordings directory with `wrapLanguageModel`; record and live use the compatible adapter. Each mode runs the call order above.
  - `src/agent/log.ts` writes one file per run.
  - `src/agent/loop.ts` is the single loop of about 100 lines (ADR 0009). It calls `generateText` with the tools, counts tool calls per response and stops at the budget.
  - `src/run.ts` swaps the single replayed call for the loop in PR B; `decide` is untouched.
  - Leads and proposed links are optional fields of the assessment, absent when empty, so existing outputs keep their bytes.
- **Settings:**
  - `.env.example` lists `DOSE_DESK_MODE`, `DOSE_DESK_MODEL`, `DOSE_DESK_BASE_URL` and `DOSE_DESK_API_KEY`, with neutral placeholders.
  - The model id lives only in `.env`. Unset, it is `hand-authored`, the id the committed recordings are keyed by (QUESTIONS.md, model ids).
- **Recordings without a key:** hand-authored, one file per model call, named by the hash the CLI prints for a missing recording, as in specs 001 and 004. Record mode needs a `.env` with a key and URL; its recordings are keyed by the real model id and are not committed here (S6). The `hard-01` and `routine-01` recordings answer directly with the final JSON and call no tool, so each case replays one model call; the tool path is tested with recordings the tests author, and tool-calling demo recordings belong with S6.
- **Reuse:**
  - From the SDK: the loop, tool schemas, mock model, model wrapper and `stepCountIs`.
  - `zod` for tool inputs; `node:crypto` for hashes; Node's `--env-file-if-exists` for `.env`.
  - Hand-written: the masking steps and the per-response budget count. No library enforces our identity list or a per-call budget.
- **Boundary:** `src/decide/` keeps its lint ban on `src/agent/` imports.
- **Split:** about 950 lines, excluding fixtures, in three linked PRs, each testable alone, risky core first.
  - **A** (masking, transport, log; about 300 lines) ships `mask.ts`, `model.ts` and `log.ts` with tests but no runtime caller. The old single-step `request.ts` mask stays the live path until B.
  - **B** (tools, loop, budget, run log; about 450 lines) wires them into `run.ts` and removes `replay.ts`, `request.ts` and their tests. If it grows past that, the run log (task 7) splits into its own PR.
  - **C** (leads and proposals; about 200 lines).
- **Out of scope:**
  - Clinic records as dose sources, and conflicts (S5b).
  - Committed real-model recordings (S6).
  - Image input.
  - The UI (S4).
  - Cost in currency: tokens are logged; prices are S5d's.

## Tasks

Test-first; tasks in the same group touch disjoint files. Dependencies are added at the start of PR A, at the exact versions of decision 1.

| # | PR | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- | --- |
| 1 | A | Masking steps 1–3 and the planted-identity block with the mock model; amend ADR 0007, SPEC.md invariant 7 and the ARCHITECTURE.md masking box (no checksum) (`src/agent/mask.ts`, `test/invariants/prompts-masked.test.ts`, docs) | A1 | `Error: Cannot find module '../../src/agent/mask.ts'` (all six tests). | [x] |
| 2 | A | Model object per mode in the call order above; a missing recording throws; record and live need a key; record-then-replay through the adapter's `fetch` stub (`src/agent/model.ts`, `test/agent/model.test.ts`) | A2 | `Error: Cannot find module '../../src/agent/model.ts'` (whole file). | [x] |
| 3 | A | `.env` only through the `cli` script; the temporary-`.env` test; `fetch` blocked in test setup; `.env.example` (`package.json`, `vitest` setup, `test/agent/env.test.ts`) | A3 | `expected [Function] to throw error including 'Tests never use the network' but got 'fetch failed'`. The `.env` test passes from the start: nothing reads the mode until PR B wires the model in. | [x] |
| 4 | A | One log file per run with `--runs`; whole-file identity scan, also over committed recordings (`src/agent/log.ts`, `src/cli.ts`, `test/invariants/run-logged.test.ts`) | A4 | `Error: Cannot find module '../../src/agent/log.ts'` (whole file). `runLog(dir, caseId)` takes the directory; parsing `--runs` in `src/cli.ts` moves to task 7, where the CLI first builds a model, so A ships no unused flag. | [x] |
| F1 | A | Review finding 1: the leak scan walks decoded values (every string and key, nested tool results included) and finds name tokens anywhere, not as whole words; log lines and recordings are parsed before scanning; fragments `LeoM`, `L.E.O.` and a name split by a newline block in system, user and tool-result messages with zero calls and a reason-only log (`src/agent/mask.ts`, ADR 0007, `test/planted.ts`, `test/invariants/prompts-masked.test.ts`, `test/invariants/run-logged.test.ts`) | A1 | `promise resolved "DefaultGenerateTextResult{ …(5) }" instead of rejecting` (17 fragment placements) and `TypeError: text.toLowerCase is not a function` (parsed log and recordings). | [x] |
| F2 | A | Review finding 2: responses keep only content, finish reason, warnings and numeric token counts; the decoded response is scanned before it is saved or returned; an endpoint error passes only its message, withheld if it holds an identity value; planted usage field, response text, replayed recording and rejection (`src/agent/model.ts`, `src/agent/mask.ts`, `test/invariants/responses-scanned.test.ts`) | A2 | Usage field and rejection: `expected true to be false` (identity in the log and in the error); response text and replayed recording: `expected undefined to be an instance of Error` (returned unchecked). | [x] |
| F3 | A | Review finding 3: every failed call logs one `failed` line (reason, mode, model, hash, latency) before the error propagates: missing or invalid recording, endpoint error, identity in the response, recording write failure; the raw error is never logged (`src/agent/model.ts`, `src/agent/log.ts`, `test/invariants/run-logged.test.ts`) | A4 | Missing recording: `expected [ Array(1) ] to deeply equal [ { event: 'failed', …(5) } ]` (old line shape); the other four: `expected [] to have a length of 1 but got +0` (no log file). | [x] |
| F4 | A | Review finding 4: top-level `envDir: false` keeps `.env` out of the test process; a regression runs this vitest config in a copy holding a `.env` with `VITE_VISIBLE=${DOSE_DESK_MODE}` (`vitest.config.ts`, `test/agent/env-vitest.test.ts`) | A3 | `AssertionError: expected 'live' to be undefined` in the spawned probe. | [x] |
| F5 | A | Re-review finding 1: the leak scan decodes every string that is JSON and scans the decoded value too, recursively, so the final JSON, tool call arguments and committed recordings are checked past their escapes; Unicode-escaped letters, newline escapes inside each token and a tool call argument are blocked in record and replay (`src/agent/mask.ts`, `test/invariants/prompts-masked.test.ts`, `test/invariants/responses-scanned.test.ts`) | A1 | `expected false to be true` (escaped JSON string) and `expected undefined to be an instance of IdentityLeak` (all six record and replay cases returned the response). | [x] |
| F6 | A | Re-review finding 2: a `zod` schema of the consumed response shape (text, reasoning and tool-call parts, finish reason, numeric token counts, warnings) parses every recording and endpoint reply before anything is logged, saved or returned, stripping unknown keys; a recording with null content is one `bad_recording` line and a safe error (`src/agent/model.ts`, `test/invariants/run-logged.test.ts`) | A4 | `expected [Function] to throw error matching /^Recording [0-9a-f]{64} is not a vali…/ but got 'Cannot read properties of null (readi…'` | [x] |
| F7 | A | Re-review 2: the leak scan also scans the joined text of every list of parts, in order (text and reasoning, and each tool call's arguments), and decodes it where it is JSON; this runs outbound, on responses in record and replay, and over committed recordings. A name split across two or three text parts, from reasoning into text, and from text into a tool call is one `identity_leak` failure with nothing returned, in replay and in record where the compatible endpoint can return that split (`src/agent/mask.ts`, `test/invariants/responses-scanned.test.ts`, `test/invariants/prompts-masked.test.ts`) | A1 | `expected DefaultGenerateTextResult{ …(5) } to be undefined` (six response cases returned the text) and `promise resolved "DefaultGenerateTextResult{ …(5) }" instead of rejecting` (outbound split). | [x] |
| F8 | A | Re-review 3: every reply is reduced at the boundary to what the caller reads, its text parts joined into one string and then each tool call; reasoning is dropped, never saved, logged or returned, and recordings store only the reduced form. Both the parsed reply and the reduced form are scanned (each string, and its decoded form where it is JSON) before saving or returning, in record and replay. Reasoning prepended to a split escaped JSON and interleaved between name fragments is one `identity_leak` failure with nothing returned (`src/agent/model.ts`, `test/invariants/responses-scanned.test.ts`) | A2 | `expected DefaultGenerateTextResult{ …(5) } to be undefined` (both replay variants returned the text) and `expected 'private chain' to be undefined` (reasoning returned in record and replay). | [x] |
| 5 | B | Tools as queries with `zod` inputs; no paths; no `data/expected` under `src/` (`src/agent/tools.ts`, `test/agent/tools.test.ts`, `test/invariants/no-ground-truth-access.test.ts`) | B1 | `Error: Cannot find module '../../src/agent/tools.ts'` (whole file). The `data/expected` guard passes from the start: no file under `src/` names it. | [x] |
| 6 | B | Loop with the per-response budget and `stepCountIs(9)` (`src/agent/loop.ts`, `test/invariants/step-budget.test.ts`) | B2 | `Error: Cannot find module '../../src/agent/loop.ts'` (whole file). | [x] |
| 7 | B | Run log completed, with the identity scan rerun over tools, `escalate` and narrative; `run.ts` uses the loop; `hard-01` and `routine-01` recordings re-authored, stdout byte-identical; `src/agent/replay.ts`, `src/agent/request.ts` and their tests removed, named in the commit message (`src/run.ts`, `data/cases/*/recordings/`, `test/invariants/run-logged.test.ts`) | B3 | Wiring (7a): `TypeError [ERR_PARSE_ARGS_UNKNOWN_OPTION]: Unknown option '--runs'` and, for a planted name variant, `SyntaxError: Unexpected end of JSON input` (no assessment). Run log (7b, its own PR on top): `expected [ 'model_call' ] to deeply equal [ 'run_started', 'model_call', …(1) ]` and `expected [] to deeply equal [ 'readBooklet', …(1) ]` (no inputs, tool calls or assessment logged). | [x] |
| 8 | C | S1 and S2 line types; `parent.txt` as recollection; the four lead rules; S2 answers and travel rejected (`src/types.ts`, `src/decide/verify.ts`, `src/decide/inputs.ts`, `data/cases/lead-01/`, `test/invariants/recollection-not-dose.test.ts`) | C1 | The four lead-01 tests: `SyntaxError: Unexpected end of JSON input` (no lead-01 recording; S2 not yet read). The S2 answer and travel rejections and the type test pass from the start: the line-id patterns already accept `S1` only. `hard-01` and `routine-01` recordings renamed to their new request hashes (the prompt and the `readBooklet` schema changed), content unchanged. | [x] |
| 9 | C | Proposed links from the final JSON only, verified, de-duplicated and sorted; verdicts and plan unchanged (`test/invariants/no-auto-merge.test.ts`) | C2 | `AssertionError: expected undefined to deeply equal [ [ 'S1-L3', 'S1-L4' ] ]`. The order-and-repetition test passes from the start: no pair was listed yet. | [x] |
| C-F1 | C | PR C review, critical 1: a verified S1 pointer filed in `leads` needs coverage that only a verified entry gives, so an undated booklet dose filed as a lead is a `coverage_gap`, and filed as an entry is `entry_unreadable` (`src/decide/verify.ts`, `test/decide/verify.test.ts`) | C1 | `expected { kind: 'verified', …(4) } to deeply equal { kind: 'escalated', …(2) }`: the lead pointer was dropped and the dose 2 plan came out definite. | [x] |
| C-F2 | C | PR C review, critical 2: each source's masked text is scanned joined, before line labels are added or a line reaches the prompt or a tool, so a name token split across two lines of `parent.txt` or `booklet.txt` is an `identity_leak` with no model call and no fragment in the log (`src/run.ts`, `test/invariants/source-scanned.test.ts`) | C1 | `SyntaxError: Unexpected end of JSON input` for both sources: no assessment, as the split name passed masking and the labelled prompt reached the recording lookup. | [x] |
| C-F3 | C | PR C review, important 3: `possibleDuplicates`, an optional list of two-string pairs, is checked at the final-answer boundary, so a malformed shape escalates `answer_unreadable` and the run is logged to `run_finished`; well-formed pairs that fail entry verification are still dropped (`src/agent/loop.ts`, `test/invariants/step-budget.test.ts`, `test/invariants/no-auto-merge.test.ts`) | C2 | `expected { kind: 'answer', …(1) } to deeply equal { kind: 'escalated', …(1) }` for each malformed shape; through the CLI, `SyntaxError: Unexpected end of JSON input` (the run exited 1 with no assessment). | [x] |
| C-F4 | C | PR C review, important 4: a replay where the query tool returns a candidate pair for two same-day booklet entries and the final answer names both entries but not the pair: the tool's candidate is in the log, the case is assessed with no `proposedLinks`, byte-identical to the direct answer (`test/cli.ts`, `test/invariants/no-auto-merge.test.ts`) | C2 | None: a regression guard over behaviour that already held; it passes from the start. Its first assertion checks that the tool did return the candidate, so the guard isn't vacuous. | [x] |
| C-F5 | C | PR C re-review, critical 1: every pointer into S1, in `entries` or `leads`, goes through the same whole-line check, so a booklet lead quoting part of its line escalates `pointer_rejected` as an entry pointer would; only verified entries cover lines (`src/decide/verify.ts`, `test/decide/verify.test.ts`) | C1 | `expected { kind: 'verified', …(4) } to deeply equal { kind: 'escalated', …(2) }`: the shortened lead "MMR second dose" left the coverage check and the dose 2 plan came out definite. | [x] |
| C-F6 | C | PR C re-review, critical 2: the masked line text of all sources, joined in prompt order (booklet, then parent), is scanned before labelling, as well as each source alone, so a name token split across the last booklet line and the first parent line, or across three lines, is an `identity_leak` with no request and no fragment in the log (`src/run.ts`, `test/invariants/source-scanned.test.ts`) | C1 | `SyntaxError: Unexpected end of JSON input` for both new splits: no assessment, as the labelled prompt reached the recording lookup. The two single-source splits pass from the start (C-F2). | [x] |

## Spec review

Review of `b37dd47`: REQUEST CHANGES, 4 critical and 7 important. All four decisions were accepted as recommended, decision 1 with exact pins.

- C1, the log scan scanned only a hash: each log line now holds the masked request, the scan covers the whole file and committed recordings, reruns in PR B over tools and narrative, and blocked requests and leak errors carry no value (checks 1, 4, 7).
- C2, step 3 equalled step 1: step 3 now ignores every non-alphanumeric character and scans name tokens, with named planted values (check 1).
- C3, `.env` could reach CLI tests: it is loaded only by the `cli` script, tested with a temporary `.env`; `model.ts` always passes a model object, never a gateway-resolved string id (checks 2, 3).
- C4, a dose could be called a lead: the source kind alone decides, with four tested rules and S1/S2 line types (check 9).
- I1, untested record path and undefined hash: fixed call order and hash definition; a record-then-replay test through a `fetch` stub (check 2).
- I2, version ranges: exact pins in decision 1 and QUESTIONS.md; neutral `.env.example` placeholders.
- I3, step 2's pattern: case-insensitive, separators allowed, no word boundary; ADR 0007, SPEC.md and ARCHITECTURE.md amended in PR A (check 1, task 1).
- I4, budget counted in `execute`: counted per response before validation, with the ninth-call rule, `stepCountIs(9)` and three tests (check 6).
- I5, tools wrote into the assessment: tools are queries; pairs count only from the final JSON, verified and sorted (checks 5, 10).
- I6, shared log file: one file per run and `--runs <dir>`; escalated and failed runs logged (check 4).
- I7, PR A unreachable and old files kept: stated in the Split; task 7 removes `replay.ts`, `request.ts` and their tests.

## Verification

**PR A**, run at `49f409d` by an independent verifier against `main` at `8b73910`, offline throughout (mock model and a stubbed `fetch`; no real endpoint or key).

| # | Check | Commands | Output (trimmed) | Pass/Fail |
| --- | --- | --- | --- | --- |
| 1 | Install, full check, exact pins | `pnpm install --frozen-lockfile`, `pnpm check`, manifest diff | Passed; 33 files, 216 tests; `ai` 7.1.7, `@ai-sdk/openai-compatible` 3.0.106 and `zod` 4.6.7 pinned exactly, no other runtime dependency. | Pass |
| 2 | Masking of planted values | Probe scripts over system, user and tool-result messages | 21 requests masked and 24 blocked, each blocked one with zero model calls and value-free error text. A name split letter by letter with line breaks reached the mock. | Fail (fixed in F1) |
| 3 | Replay, modes, `.env` isolation | `node src/cli.ts assess hard-01` with and without a live `.env`; offline record/replay | Spawned runs ignore `.env`; replay output identical. | Pass |
| 4 | Run log | Probe runs | One file per run; a blocked event holds only its type and reason; recordings scan clean. A transport failure left no log line. | Fail (fixed in F3) |
| 5 | Output parity, reds | `cmp` hard-01 and routine-01 against `main`; Tasks rows | Identical; reds recorded. | Pass |

Defects: the two failures above, both also found by the code review and fixed (F1, F3). After all fixes, at `d6630ba`: `pnpm check` exits 0 (35 files, 263 tests), and `hard-01` and `routine-01` are byte-identical to `main`.

**PR B**, run at `fc3992a` (and the stacked run log at its first tip) by an independent verifier against `main` at `399724f`, offline throughout.

| # | Check | Commands | Output (trimmed) | Pass/Fail |
| --- | --- | --- | --- | --- |
| 1 | Install and full check | `pnpm install --frozen-lockfile`, `pnpm check` | Passed; 36 files, 275 tests. | Pass |
| 2 | Demo replay parity | `node src/cli.ts assess hard-01 --runs <scratch>`, same for routine-01, also under `env -i`; `cmp` | All runs exit 0; stdout identical to `main`. | Pass |
| 3 | Budget | Mock-model probe: nine invalid calls, a batch crossing eight, a model that never stops | Each ends `step_budget` with no ninth call run. With an escalation in the same reply as a ninth call, the reason was the escalation. | Fail (fixed) |
| 4 | Tools | Schemas, path boundary, an assessment with seven extra tool calls | Queries only, no path, nothing under `src/` names `data/expected`; the assessment is unchanged. | Pass |
| 5 | Removed modules, isolation, reds | File absence; `src/decide/` imports; Tasks rows | Old replay and request modules and tests gone; no agent import in `src/decide/`; reds recorded. | Pass |
| 6 | Missing recording | Remove hard-01's recording in scratch | Exit 1 naming the hash; one failure event logged. | Pass |

Defects: the budget reason (fixed, budget checked before escalation). The run-log defect is the stacked PR's. After the fixes, at `8ba24c5`: `pnpm check` exits 0 (36 files, 282 tests); `hard-01` and `routine-01` byte-identical to `main`.

**Run log (PR B, stacked)**, run at its first tip by the same independent verifier, offline.

| # | Check | Commands | Output (trimmed) | Pass/Fail |
| --- | --- | --- | --- | --- |
| 1 | Install and full check | `pnpm install --frozen-lockfile`, `pnpm check` | Passed; 36 files, 278 tests. | Pass |
| 2 | Run events | Replay both demos, parse every JSONL event | `run_started` with inputs and the approval set, `model_call`, `run_finished` with knowledge versions, statuses and narrative; booklet hash and verdicts match. | Pass |
| 3 | Identity scan | Scan raw and decoded lines against each case's identity; put the synthetic name in an approval basis in scratch | Demo logs clean; the approval-basis name reached the log. | Fail (fixed in L-F3) |

After the fixes, at `ddc36b9`: `pnpm check` exits 0 (36 files, 293 tests); `hard-01` and `routine-01` byte-identical to `main`.

**PR C**, run at `51b66ab` by an independent verifier against `main` at `9203ea5`, offline, with hand-edited recordings renamed to the hashes the CLI printed.

| # | Check | Commands | Output (trimmed) | Pass/Fail |
| --- | --- | --- | --- | --- |
| 1 | Install and full check | `pnpm install --frozen-lockfile`, `pnpm check` | Passed; 38 files, 301 tests. | Pass |
| 2 | lead-01 | `node src/cli.ts assess lead-01 --runs <scratch>`; scan stdout, log and recording | Assessed; the recollection is a lead, never a dose; no identity value anywhere. | Pass |
| 3 | The four lead rules | Scratch copies: an S2 pointer moved into `entries`; an S1 dose pointer moved into `leads`; `leads` deleted; `parent.txt` removed | Still a lead, output identical; `coverage_gap` naming `S1-L3`; code lists `S2-L1` as a lead; only `leads` differs. | Pass |
| 4 | S2 answer and travel | `--answer S2-L1=…`, `--travel S2-L1` | Each exits 1 requiring an S1 line. | Pass |
| 5 | Proposed links | A valid pair plus a self-pair, an S2 pair, a reversed, a repeated and an unverified pair | Only the valid S1 pair appears, once, sorted; everything else identical. | Pass |
| 6 | Parity and reds | `cmp` demos against `main`; Tasks rows 8 and 9 | Identical; reds recorded. | Pass |

Defects: none. After the review fixes, at `9f6f18e`: `pnpm check` exits 0 (312 tests); `hard-01` and `routine-01` byte-identical to `main`.

## Code review

**PR A**, reviewing `351aae9..49f409d`. Verdict: **REQUEST CHANGES → fixed**, approved at `d6630ba` after four re-reviews, each with offline probes (171 identity probes at the last).

- Critical, name fragments reached the wire and the log (a first name joined to an initial, a dotted first name, a name split by a newline): the scan walks decoded values and matches name tokens anywhere; log lines and recordings are parsed before scanning (F1).
- Critical, response fields bypassed the scan (an extra usage field, saved responses, endpoint error text): only the consumed fields are kept, the response is scanned before it is saved or returned, and an unsafe error is replaced (F2).
- Important, a failed call could leave no run record: every failure writes one `failed` line first (F3).
- Important, the test process could read `.env` through variable expansion: `envDir: false` (F4).
- Re-reviews: an identity escaped inside JSON text (F5); a malformed recording logged as success, now validated by a schema (F6); an identity split across parts (F7); and reasoning parts around the fragments (F8). The last fix ends the class: every reply is reduced at the boundary to exactly what the caller reads (joined text, then each tool call), reasoning is dropped, and that reduced form is what is scanned, saved and returned.

Accepted: fail-closed substring matching, so a name token inside another word blocks the line (`QUESTIONS.md`); `--runs` wired in PR B; the committed recordings move to the reply shape in PR B.

**PR B**, reviewing `main...fc3992a`. Verdict: **APPROVE WITH CHANGES → fixed**, approved at `8ba24c5` on re-review (all four mutants killed). No critical finding.

- B1, the budget tests passed with a ninth call run or a crossing batch dropped whole: the loop logs each call it ran, and the tests count executed calls (B-F1).
- B2, `escalate` passed unverified line ids into the assessment: only the case's own ids are kept, once each, in booklet order; unknown ids are dropped (B-F2).
- B3, a fenced or non-JSON final answer crashed the case: it escalates `answer_unreadable`, unrepaired (B-F3).
- Verifier: with a ninth call and an escalation in one reply, the reason is `step_budget` (B-F4).

Accepted: the demo recordings answer directly and call no tool; the agent escalation reasons are typed in `src/types.ts`; `identity_leak` names no line.

**Run log (PR B, stacked)**, reviewing its first tip. Verdict: **APPROVE WITH CHANGES → fixed**, after two re-reviews. No critical finding.

- L1, a run failing after the model step logged no outcome: one `run_failed` line with a fixed reason (L-F1).
- L2, failed and budget-dropped tool calls were not logged: logged as `failed` and `over_budget` (L-F2).
- Verifier, an identity value in an approval basis reached the log: every line is scanned before it is written, a leaking line becomes a `redacted` event and the run fails closed (L-F3).
- Re-review, the scan covered code-written words, so a patient named Ella or Ting (inside "rubella", "conflicting-date") could not be assessed; it now covers only values from outside the code (L-F4), and in `run_started` only the case name and each approval's basis (L-F6, a patient named Sim and the key `simulated`).
- Re-review, a leak thrown in the SDK's step callback was swallowed and the run went on: the loop records the refusal, stops, and throws after the call returns (L-F5).

**PR C**, reviewing `main...51b66ab`. Verdict: **REQUEST CHANGES → fixed**, approved at `9f6f18e` after two re-reviews (18 probes at the last). Two critical and two important findings, then two critical variants.

- Critical, a booklet dose filed as a lead could disappear (an undated "MMR second dose given" line): a verified S1 pointer in `leads` needs a verified entry to cover it (C-F1); every S1 pointer, in either array, now gets the same whole-line check, so a shortened quote escalates `pointer_rejected` (C-F5).
- Critical, a name split across lines passed the scan because line labels broke the match: each source's masked text is scanned joined before labelling (C-F2), and so is the text of all sources joined in prompt order (C-F6).
- Important, a malformed `possibleDuplicates` aborted the case: it is validated at the final-answer boundary and escalates `answer_unreadable` (C-F3).
- Important, nothing proved a tool-found pair stays out of `proposedLinks`: a replay where the query returns the pair and the answer omits it gives no `proposedLinks` and the direct answer's bytes (C-F4).

Accepted: the demo recordings renamed to new hashes (prompt changed, content unchanged); tests with no red recorded as guards; well-formed pairs that fail entry checks dropped; an S2 pointer whose quote doesn't match is ignored, since it can't hide a booklet dose and dose-like recollection lines become leads by code.
