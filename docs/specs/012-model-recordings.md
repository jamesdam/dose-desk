# 012. Model recordings and the full-system row

- **Issue:** none yet (follows #11; the project owner provided an endpoint key and a $50 budget) · **Critical:** yes (the model step and the evaluation's headline) · **Invariants:** 7, 9, 10, 11, 12 (and 1, 8 kept) · **ADRs:** 0001, 0007, 0008, 0009
- **Approved:** coordinator, delegated by project owner, 2026-12-18. Decisions: 1a (neutral closed labels, endpoint id in local .env only), 2a (a final answer tool, strict), 3a (committed summary checked against the replay), and the review decisions as recorded.

## Where things stand

- **The model has never been measured.** `evals/results.md` runs two rows with no model; variants 2 and 3 are "not run" because the 300 generated cases have no recordings.
- **The pilot** (coordinator, gen-001 to gen-010, record mode, current prompt, no code change) assessed 2–3 of 10 cases at every tier, against 7 of 10 for the code-read assessment. Every failure failed safe: the case went to a person. The pilot spent about $0.82.

  | Tier | List price in / out, USD per million tokens | Assessed | Main escalations | Calls / case | Cost / case |
  | --- | --- | --- | --- | --- | --- |
  | small | $0.10 / $0.50 | 3 / 10 | `agent_escalated` 3, `answer_unreadable` 2 | 3.6 | $0.0016 |
  | mid | $2 / $10 | 2 / 10 | `step_budget` 6 | 3.8 | $0.027 |
  | large | $4 / $20 | 2 / 10 | `answer_unreadable` 6 | 3.6 | $0.053 |

  The escalations come from the answer contract; the pilot's failure reasons alone don't show how well a model reads:
  1. the final JSON comes fenced or after a sentence, and the strict parse refuses it;
  2. models issue 9–10 tool calls in parallel and cross the 8-call budget (invariant 10);
  3. the small model calls `escalate` to say the record is fine;
  4. record mode fails `write_failed`, because a generated case has no `recordings/` folder.
- **Model ids.** The replay key hashes `DOSE_DESK_MODEL`. Committed files may not name a model or vendor (AGENTS.md); QUESTIONS.md's two "model ids" entries left this open.
- **Where recordings live.** Each demo case keeps them in `data/cases/<case>/recordings/`. The generated cases can't: `evals/committed.test.ts` requires `data/generated/` to hold exactly what the generator writes.
- **Two screens say "generated cases have no recordings"** (`web/ops.tsx`, `src/demo.ts` and the transcript). That stops being true once they have them.

## Decisions for the human

1. **Keeping the model's name out of committed files.**
   - (a) **A neutral label, separate from the endpoint id.** `DOSE_DESK_MODEL` is one of a closed set of labels, `hand-authored`, `small`, `mid` and `large`: the hash, the recordings' folder, the run log and the results use it. Any other value is rejected before any file or network I/O, which also rules out a label that is a path. `hand-authored` is replay only: record or live with it fails. A new `DOSE_DESK_ENDPOINT_MODEL`, read only in record and live mode and only from local `.env`, is the id sent to the endpoint.
   - (b) Hash the endpoint id and rename the files afterwards. Two names for one recording, and replay can't check which.
   - **Recommend (a).** The endpoint id is never hashed, logged by our code or written by it. It resolves both QUESTIONS.md entries.
2. **The answer contract** (pilot failures 1–3).
   - (a) **A final-answer tool.** An `answer` tool whose input schema is the `Answer` schema already in `loop.ts`, with no `execute`, like `escalate`. The rules are in check 4. Nothing strips fences or repairs JSON. The prompt's "Reply with JSON only" line becomes two lines: "You have 8 tool calls in all, `answer` included; most records need two or three, one at a time." and "Finish by calling `answer` with the JSON." `escalate`'s description becomes: "Only when the record cannot be read safely. Never to say the record is fine: to finish, call `answer`."
   - (b) The SDK's structured output alongside tools. It depends on each endpoint's support for a response format together with tools, which the project's one endpoint adapter can't promise.
   - (c) Loosen the parse to strip fences and prose. It repairs model output, which spec 005 (B-F3) ruled out.
   - **Recommend (a).** It fits ADR 0009's one loop, and the answer is a tool call checked against the same schema. Whether it fixes the pilot's failures is measured, not assumed (check 6).
3. **The full-system row's latency.** Replay has no latency.
   - (a) **A small committed summary**, written once from the recording run's logs into `data/recordings/<label>/summary.json`, and checked by `pnpm eval` against the replay (check 8).
   - (b) "Measured once at recording", in prose only. Nothing checks it.
   - **Recommend (a).** It is also the one place the tier and price are written.

Settled without a decision:
- **Variant 2 stays not run.** No switch separates the investigation policies from `decide`. Adding one touches the decision path for a row no reader needs, and a second recording run.
- **Only the generated cases' recordings move.** They go to `data/recordings/<label>/<case>/<hash>.json`. The demo cases keep theirs in `data/cases/<case>/recordings/`. `Agent` gains `recordingsOf(caseDir)`, as it has `runs`, so each caller says where a case's recordings are.

## Outcome and checks

The evaluation has a full-system row: the 300 generated cases replayed from committed recordings of one model tier, scored by the existing scorer, with calls, tokens, list-price cost and recorded latency, and no model named.

| # | PR | Acceptance check |
| --- | --- | --- |
| 1 | A1 | **Labels** (decision 1a). `settingsFrom` accepts only `hand-authored`, `small`, `mid` and `large`, and rejects any other label, including one with a path separator, before any I/O. Record or live with `hand-authored` fails, and so does record or live without `DOSE_DESK_ENDPOINT_MODEL`. The endpoint receives the endpoint id; the hash, the recording's path and the run log hold the label. Replay needs no key, URL or endpoint id. |
| 2 | A1 | **Where recordings go** (pilot failure 4). Record mode creates `data/recordings/<label>/<case>/` and writes there. It refuses to start on a case folder that already holds recordings, as the generator refuses a non-empty output, so one case's calls always come from one recording run. One set being one run from one endpoint model is kept by the paid-run procedure (Plan). The existing write-failure test stays, with a parent that is a file. |
| 3 | A1 | **The run log covers both roots.** `test/invariants/run-logged.test.ts` scans the recordings under `data/cases/*/recordings/` and `data/recordings/`, resolves each one's case identity, and fails on a recording whose case it can't find; only `summary.json` is skipped. A planted leak in a copy proves the scan reaches the new root. |
| 4 | A2 | **The answer contract** (decision 2a). In order:<br>1. **The budget first:** more than 8 calls in all, `answer` and `escalate` included, escalates `step_budget`, whatever else the turn holds. Seven queries then `answer` is within it.<br>2. **Any `answer` call ends the loop.**<br>3. **Accepted:** exactly one `answer`, the only tool call in its turn, whose input passes the strict `Answer` parse. Prose beside it is ignored.<br>4. **`answer_unreadable`**, with no retry or repair: two `answer` calls, `answer` beside another tool, invalid input (fenced or not JSON), or a final reply with text and no `answer`.<br>5. **`escalate`** keeps its reason and verified lines.<br>One test per rule, plus seven queries then `answer`, and an overflow with `answer` in the same turn. The request hash includes each tool's description as well as its schema (ADR 0008), so a wording change alone needs new recordings. SPEC.md invariant 10 and ADR 0009 say `answer` is the ninth tool and the budget stays eight calls in all. |
| 5 | A2 | **The demo and the screens still tell the truth** (invariant 12).<br>• The three hand-written recordings become one `answer` call each, under the hash the replay miss names, in place.<br>• The mutation helpers and the deterministic property fixture move from text answers to `answer` arguments.<br>• `pnpm demo`, `docs/demo.txt` and the screen give the same verdicts. The honesty line becomes "one call, whose only tool call is the final answer", in the transcript, README and tests, and the demo test reads that single call from the run log.<br>• `web/ops.tsx`, `src/demo.ts`, their tests, the transcript and the README say the operations view reads every case in code, with no model, and only the evaluation replays the model's recordings. |
| 6 | — | **The paid slice** (coordinator, key in local `.env`, nothing committed). Fixed now:<br>• gen-001 to gen-010, the pilot's cases;<br>• the small and mid tiers, large only if neither qualifies.<br>Each run is scored through the evaluation harness. The spec's Verification gets a table of assessed and critical-error counts beside the pilot's. A tier qualifies with no critical error. Of those, the most cases assessed wins, the cheaper on a tie. If none qualifies, the work stops there. The choice is recorded in the spec before the full run. |
| 7 | B | **The full-system row.** `pnpm eval` replays every generated case under the chosen label, with replay forced, and scores it with the existing scorer. It reports model calls and input and output tokens from the recordings' usage, and cost as a list-price estimate, not billing. It is named by tier and price, as in "Full system (variant 3), mid tier, $2 / $10 per million tokens list price", never by model. A missing recording fails the run, with live settings present too; it is never shown as "not run". The README and results say:<br>• what the row shows, escalations included;<br>• that an assessed case can still need review;<br>• that the ten selection cases are among the 300;<br>• that variant 2 was not run, and why. |
| 8 | B | **The summary is checked, not trusted** (decision 3a).<br>• `summary.json` holds the label, case count, call count, latency, and the price in USD per million tokens with the date it was read. It is labelled historical: measured once, at recording.<br>• A case's latency is the sum of its calls' recorded latency, escalated cases included; the median and 90th percentile use the nearest-rank method.<br>• `pnpm eval` fails if the summary's label, case count or call count differ from the replay, or if any replayed call lacks usage. Tests cover a mismatched summary and a missing later call.<br>• The committed `evals/results.md` equals a fresh run. `evals/no-model.test.ts` still proves the two code rows build no model. |
| 9 | B | **Committed recordings are clean.** CI's leak scan covers every committed recording, against its own case's identity (check 3). Before any push, the coordinator's local deny-list gate scans the whole diff: recordings, summary and results, count only. |

## Plan

- **The paid run** is a procedure the coordinator follows, not code.
  1. After PR A2 merges, record the slice (check 6) into a scratch recordings root, outside the repo.
  2. Record all 300 generated cases at the chosen tier into `data/recordings/<tier>/`. At the pilot's 3.6–3.8 calls per case that is about $0.50 (small), $8 (mid) or $16 (large).
  3. **Budget stop:** record case by case and add up the cost from each call's usage after every case. Before the next case, stop if the spend so far plus a reserve would pass $50. The reserve is twice the largest cost of one case seen so far, and the spend includes the pilot's $0.82. A call with no usage stops the run. The project owner can also set a spending limit with the provider.
  4. **One set, one run:** the label's folder `data/recordings/<tier>/` doesn't exist before the first case, and `DOSE_DESK_ENDPOINT_MODEL` stays the same for the whole run. A failed case's folder is deleted before that case is retried.
  5. Run the deny-list gate (check 9), then write `summary.json` from the run's logs, which stay under the gitignored `runs/`.
- **Safeguards suggested in review and not adopted**, since this is a demo and each has a cheaper guard:
  - **Hard spending-limit code:** the procedure above, and an optional provider limit, cover a single coordinated run.
  - **A pinned endpoint digest:** the closed labels, the per-case-folder refusal and step 4 of the procedure make one set one run.
  - **A runtime check that a reply doesn't echo the endpoint id:** the deny-list gate over the whole diff, before any push, catches it in committed files, and run logs are never committed.
  - **A digest binding the summary to its recordings:** the summary's counts are checked against the replay instead.
- **Repo size:** about 1,100 recordings of 1–3 KB, roughly 2–3 MB, in one folder per case. Recordings are data and don't count toward a PR's lines.
- **Reuse:**
  - the SDK's tool definition for `answer` (zod schema, no `execute`);
  - `node:fs` `mkdirSync` with `recursive`;
  - the existing scorer, run log, leak scan and results renderer.
  - Hand-written: the summary reader, a few lines. No percentile code is in the repo: `summary.json`'s median and 90th percentile were computed once by the coordinator from the recording run's logs, by nearest rank (rank = ceil(p × n)) over each case's summed `model_call` latency, all 300 cases, escalations included. The logs stay under the gitignored `runs/` and are not committed.
- **New dependencies:** none.
- **Out of scope:** variant 2; recording more than one tier in full; live calls in CI; prompt tuning beyond the lines above; any change to the code that decides.
- **Split:** each commit passes `pnpm check`.
  - **PR A1, labels and storage:** checks 1–3, about 250 lines.
  - **PR A2, the answer contract:** checks 4–5, about 350 lines. The answer tool, the description in the hash, the rewritten demo recordings and the fixture migration go in one commit, since any of them alone re-keys every recording.
  - **The paid steps:** check 6, then the full run, recorded in this spec's Verification.
  - **PR B, the row:** checks 7–9, about 300 lines, with the recordings and `summary.json` (data) in the same commit as the row that reads them.

## Tasks

Test-first; each task has its own red and its own commit, and each commit passes `pnpm check`.

| # | PR | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- | --- |
| 1 | A1 | Closed labels, replay-only `hand-authored`, the endpoint id from `.env` (check 1; `src/agent/model.ts`, `test/agent/model.test.ts`) | A1 | `expected [Function] to throw an error` for each refused label, for `hand-authored` in record and live, and for a missing endpoint id; `expected 'small' to be 'endpoint-model-id'` (the endpoint was sent the label) | [x] |
| 2 | A1 | `recordingsOf` on `Agent`; record mode creates the folder and refuses a non-empty case folder; the write-failure test kept (check 2; `src/run.ts`, its callers, `test/agent/model.test.ts`) | A1 | `Recording ... could not be written to .../small/gen-001` (no folder creation); `expected [Function] to throw an error` (non-empty set accepted); `promise resolved "{ kind: 'assessed', …}" instead of rejecting` (recordingsOf ignored); `expected 1 to be +0` (CLI --recordings unknown) | [x] |
| 3 | A1 | The run-log scan over both recording roots, with a planted leak (check 3; `test/invariants/run-logged.test.ts`) | A1 | `expected [] to deeply equal [ Array(1) ]` (planted leak under data/recordings/ not reached); `promise resolved "[]" instead of rejecting` (recording of an unknown case passed) | [x] |
| 4 | A2 | The `answer` tool and its rules, the descriptions in the hash, the prompt and `escalate` wording; the demo recordings, mutation helpers and property fixture migrated; SPEC.md and ADR 0009 amended (checks 4, 5; `src/agent/loop.ts`, `src/agent/tools.ts`, `src/agent/model.ts`, `test/invariants/step-budget.test.ts`) | A2 | 17 answer-contract tests in `step-budget.test.ts`, e.g. `expected { kind: 'escalated', …(1) } to deeply equal { kind: 'answer', …(1) }` (seven queries then `answer` not accepted) and `expected { kind: 'answer', …(1) } to deeply equal { kind: 'escalated', …(1) }` (text read as the answer); `promise resolved "DefaultGenerateTextResult{ …(5) }" instead of rejecting` (a description change replayed the old recording); the honesty line's new wording not found in the tour and README | [x] |
| 5 | A2 | The operations view, the tour, the transcript and the README say only the evaluation replays the model (check 5; `web/ops.tsx`, `src/demo.ts`) | A2 | `expected '...Read by code, no model. Generated cases have no recordings: ...' to contain 'Read by code, no model: every booklet line that may record a dose is taken as an entry. Model recordings are for the evaluation only.'` (ops header); the same for scene 3 of the tour and the README line | [x] |
| 6 | B | `summary.json` read and checked against the replay (check 8; `evals/recording-summary.ts`); its nearest-rank latency was computed once by the coordinator from the uncommitted run logs, not by repo code (Plan) | B | `Cannot find module './recording-summary.ts'`: no reader or check, so a mismatched label, case count or call count, a later call with no usage, and a summary of another shape all went unchecked | [x] |
| 7 | B | The full-system row with the recordings, the summary, `evals/results.md` and the README, in one commit (checks 7–9; `evals/results.ts`, `evals/no-model.test.ts`) | B | `expected '# Evaluation results…' to contain '| Full system (variant 3), small tier…'` (row not run); `expected [ …(2) ] to have a length of 3` (no full-system listing); `fullSystem is not a function` (a missing recording under live settings untested); `expected '…Variant 2…' not to contain 'Full system'` (still listed as not run); README test: `expected '# Dose Desk…' to contain 'Full system (variant 3), small tier, …'` | [x] |

## Spec review

Reviewed at `0b8523a`: REQUEST CHANGES, eight findings. The coordinator decided each for the project owner, taking the smallest fix that holds for a demo.

1. **Budget stop could overshoot.** It is now a procedure: case by case, with a reserve of twice the largest per-case cost, a stop on a call with no usage, the pilot's spend included, and an optional provider limit. No hard-limit code (Plan).
2. **A tier didn't identify a recording.** Labels are a closed set checked before I/O, `hand-authored` is replay only, record mode refuses a non-empty set, and tool descriptions join the hash (checks 1, 2, 4). No pinned digest (Plan).
3. **An endpoint id could be echoed.** No runtime check. The deny-list gate scans the whole diff before any push, run logs stay in the gitignored `runs/`, and CI's identity scan of recordings stays (check 9).
4. **The terminal behaviour was incomplete.** Check 4 now gives the order: budget first, then any `answer` ends the loop, exactly one valid `answer` alone is accepted, and the rest escalate `answer_unreadable`. It also names the tests and the SPEC.md and ADR 0009 amendments.
5. **Commits couldn't each pass.** The answer tool, the re-keyed demo recordings and the fixture migration go in one commit. The run-log scan covers both roots, and the write-failure test stays. Demo recordings stay where they are; only generated recordings get the new root. The row ships with its recordings and summary (Split).
6. **Two screens would claim no recordings.** The operations view, the tour, their tests, the transcript and the README say operations reads with code and only the evaluation replays the model (check 5).
7. **The summary couldn't be checked.** Its label, case count and call count are checked against the replay, and missing usage fails. Latency is the sum of a case's calls, at nearest-rank percentiles, labelled historical. The price is in USD per million tokens with its date, and cost is a list-price estimate. No digest (check 8).
8. **Selection wasn't reproducible.** The slice and tiers are fixed. It is scored through the harness with critical-error counts, stops if no tier qualifies, and the choice is recorded before the full run. It is disclosed that the slice is among the 300 and that an assessed case can still need review (checks 6, 7).

Sizes: A1 about 250 lines, A2 about 350, B about 300 plus data. PR A is split in two, since together they passed 400.

## Verification

### PR A1

Verified on `feat/012-recordings-a1` at `d2ee0df` with no `.env`. The recording endpoint was a loopback HTTP stub with dummy settings and a fixed JSON answer.

- **Check 1 — FAIL.** `pnpm cli assess routine-01` exited 0 with `assessed`. With `DOSE_DESK_MODE=record` and `--cases "$scratch/missing"`, labels `unknown`, `../small` and `hand-authored` each exited 1 with a label error. Those runs made zero requests and created no output directories. Adding `--approvals "$scratch/absent-approvals.json"` to each returned `ENOENT` for that file before the label error. With `small` and the endpoint id unset, both record and live exited 1 and reported the missing setting.
- **Check 2 — FAIL.** `pnpm cli assess gen-001 --cases "$scratch/cases" --runs "$scratch/runs" --recordings "$scratch/recordings"` in record mode with `small` wrote one hash-named file under `recordings/small/gen-001/`. The stub received the dummy endpoint id. The label appeared in the recording path and run log, and the recording JSON contained only the reply fields. The dummy endpoint id appeared in neither file. A second record for `gen-001` exited 1 with “The recordings folder already holds recordings” and made no request. Running the same command in replay with only the label set gave byte-identical assessment output and made no request. Recording a second copied case, `gen-002`, under the same root and label exited 0 and made a second request. The refusal applies per case folder, while the check requires refusal for an occupied label set.
  - **Resolved by coordinator decision 2 (PR A1 review):** the refusal stays per case folder, since the CLI records one case per process and a set-level refusal would refuse every case after the first. Check 2 now says per case folder, and the paid-run procedure keeps one set one run (Plan, step 4).

- **Check 3 — PASS.** The CLI runs above exercised both recording layouts. For the scan itself, `pnpm exec vitest run test/demo.test.ts test/invariants/run-logged.test.ts --reporter=default --reporter=verbose` passed 40 tests. The committed recordings scan passed, the planted leak in the generated-case root was found with `summary.json` beside it, and the orphan case was rejected. `test/demo.test.ts` passed 11 tests in 2,651 ms.
- **Repository check — PASS.** `pnpm check` passed typecheck, lint, format and tests. Output: `Test Files 69 passed (69)`, `Tests 687 passed (687)`, `Duration 11.25s` for the test suite.

### PR A2

Verified at `9b4ad9a` against `origin/main` at `189ec2a` with `.env` absent and endpoint settings cleared for replay.

- **Check 4 — PASS.** Recorded the CLI runs against a loopback HTTP stub with dummy credentials and label `small`. Command: `pnpm cli assess gen-001 --cases "$scratch/cases" --runs "$scenario/runs" --recordings "$scenario/recordings"`. The case was copied from the generated fixtures. Each run used its own scratch root. The response and recording counts agreed.

  | Stub response | CLI output | HTTP requests |
  | --- | --- | --- |
  | One valid `answer` alone | `assessed` | 1 |
  | Plain JSON text, fenced JSON text, two answers, answer with a query, invalid schema input, fenced answer input | `answer_unreadable` for each | 1 each |
  | Eight queries plus `answer` in one response | `step_budget` | 1 |
  | Seven queries followed by `answer` on the next response | `assessed` | 2 |
  | `escalate` with out-of-order, duplicate and unknown line IDs | `agent_escalated`, “Verify the written entries.”, `["S1-L3","S1-L4"]` | 1 |

- **Check 5 — PASS.** Ran `pnpm demo` and `pnpm cli assess <case> --runs "$scratch/runs"` on both revisions. `diff -u` was empty for the three assessments (`routine-01`, `hard-01`, `lead-01`). The tour's raw diff had three copy edits, two describing the single final answer call and one saying operations reads every case in code and replay recordings are for evaluation only. All verdicts and totals matched. `diff -u docs/demo.txt "$scratch/head/demo"` was empty.
- **Screen — PASS.** Ran `pnpm ui --host 127.0.0.1 --port 4312 --strictPort --bypass-lock` and opened `/?view=ops` and `/?case=routine-01` in a browser. The operations header said each possible booklet entry is read by code without an endpoint call and recordings are for evaluation only. The routine case rendered evidence and the assessment. Screenshots: `operations.png` and `routine-01.png` in the review directory `.local/reviews/012-prA2-shots/` outside the worktree.
- **Repository check — PASS.** `pnpm check` passed typecheck, lint, format and tests. Output: `All matched files use Prettier code style!`, `Test Files 69 passed (69)`, `Tests 700 passed (700)`.

### Check 6: the paid slice and the tier choice

Run by the coordinator on 2026-12-18 at `origin/main` `293dff9` (PR A2 merged), in record mode into a scratch root outside the repo. Cases gen-001 to gen-010, at the small and mid tiers. Each assessment was scored with `score` from `evals/score.ts` against its expected file. The pre-fix figures are the pilot's (Where things stand).

| Tier (list price, USD per MTok in / out) | Pre-fix assessed | Assessed | Critical errors | Verdicts correct | Model calls | Tokens in / out | Mean latency per case | Cost per case (list-price estimate) |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| small ($0.10 / $0.50) | 3 / 10 | 7 / 10 | 0 | 44 / 67 | 32 | 87,587 / 14,204 | 7.6 s | $0.0016 |
| mid ($2 / $10) | 2 / 10 | 7 / 10 | 0 | 44 / 67 | 29 | 76,859 / 8,457 | 7.6 s | $0.024 |

- The three cases not assessed at either tier, gen-004, gen-006 and gen-007, escalate `entry_unreadable` on lines the code itself can't read. Code-read escalates the same three. The 23 verdicts not counted correct are those three cases' verdicts.
- Four of the seven assessed cases are held for review, and each of those is expected to be held: an assessed case can still need a person.
- The ten slice cases are among the 300 of the full run.
- **Choice: small.** Both tiers qualify, with no critical error. They tie on cases assessed, so the cheaper one wins. Recorded before the full run.
- Spend so far: about $1.34, including the pilot ($0.82) and an early slice on the PR A2 branch ($0.27).

### PR B

Verified at `5c76641` in a scratch archive of the branch with no `.env`, a cleared environment apart from the executable path and run settings, and outbound networking denied.

- **Check 7, offline replay — PASS.** Ran `pnpm eval` and compared the fresh `evals/results.md` to the committed file with `cmp`. Output was `Outbound attempts: 0` from a scratch fetch and socket probe, and `cmp` exited 0. With one `gen-001` recording moved out of the scratch recording directories, `pnpm eval` exited 1 with `No recording for request 5efa01c0…`. The environment requested live mode and pointed at `http://127.0.0.1:1/v1` for the missing-file run.
- **Check 7, CLI and copy — PASS.** Ran `DOSE_DESK_MODEL=small pnpm cli assess <case> --cases data/generated --recordings data/recordings`. Both the CLI and the evaluation row returned `assessed` for `gen-001` and `gen-002`, and `escalated` with `entry_unreadable` for `gen-004`. The README and results name variant 3 as the small tier at $0.10 / $0.50 per million tokens, explain that an assessed case can still need review, include the ten selection cases in the 300, and explain why variant 2 was skipped. Their figures agree with the table: 232 assessed (80 settled and 152 held), 68 escalated whole (45 expected settled and 23 expected held), zero critical errors, 974 calls and a $0.49 list-price estimate. The 68 escalation reasons in the results sum to 57 `entry_unreadable` and 11 `answer_unreadable`.
- **Check 8, summary — PASS.** Changed `calls` from 974 to 973 in the scratch `summary.json` and ran `pnpm eval`. Exit 1, `The summary has 973 calls; the replay made 974`. The unchanged results show 2,653,413 input and 449,149 output tokens, with historical median 7.8 s and 90th percentile 11.2 s per case.
- **Check 9, committed recording scan — PASS.** The repository suite ran the scan against the committed fixtures and the scratch tests for a planted leak and an orphan recording. The separate pre-push deny-list gate is assigned to the coordinator.
- **Repository check — PASS.** `pnpm check` passed typecheck, lint, formatting and tests. Output included `All matched files use Prettier code style!`, `Test Files  70 passed (70)` and `Tests  711 passed (711)`.

## Code review

### PR A1

Review of `d2ee0df`: APPROVE WITH CHANGES, three important findings, all resolved on `feat/012-recordings-a1`.

1. **The CLI read the approvals file before it checked the label.** `settingsFrom` is now the first statement of the `assess` branch. A CLI test with an unknown label and an absent approvals file fails on the label error.
2. **The refusal is per case folder, but check 2 said per label set.** Coordinator decision: keep it per case folder. Check 2, Tasks row 2, the pinned-digest line and the comment in `src/agent/model.ts` now say per case folder. The paid-run procedure gains step 4: the label's folder is absent before the first case, and the endpoint id is unchanged for the whole run. This also answers the verifier's check 2 FAIL.
3. **An endpoint error could carry the endpoint id.** `sent` withholds a message that includes the endpoint id, as it does one holding an identity value, with a fixed sentence. One test: a 404 naming the id surfaces as withheld, without the id.

### PR A2

Review of `9b4ad9a`: APPROVE WITH CHANGES, two important findings, both resolved on `feat/012-recordings-a2`.

1. **A text-only reply could report a false budget overrun.** The finish-reason fallback in `src/agent/loop.ts` is removed; the call count alone is the budget check. Regression in `test/invariants/step-budget.test.ts`: a text-only first reply whose finish reason says tool-calls takes one turn and escalates `answer_unreadable` (red: `step_budget` returned).
2. **The demo described two replay contracts.** The honesty line now reads "one replay per run, whose only call is the final answer" in the tour, the transcript and the README, since hard-01 is replayed once per reading. The README's unbuilt item is narrowed to multi-step investigation in the demo. The evaluation-only statement now names the recordings of the generated cases, on the screen, in the tour, the transcript and the README. The wording tests follow, and the operations screenshot is recaptured. This wording supersedes the lines quoted in check 5.

### PR B

Review of `5c76641`: APPROVE WITH CHANGES, three important findings, all resolved on `feat/012-recordings-b`.

1. **The recordings keep the endpoint's own tool-call ids, whose format hints at the provider.** Coordinator decision, delegated by the project owner, who can overturn it: keep the data as recorded. QUESTIONS.md records it as settled, with the reason: rewriting would re-key every later turn and make the recordings differ from what the endpoint returned. A neutral rewrite is possible later with no model call. The data is unchanged.
2. **Three README figures were not tied to the results.** `evals/readme.test.ts` now reads the 8, 11 and 10 unreadable-answer counts, and the single case that spent its calls, from the "Against the code-read assessment" bullet of `evals/results.md`, and checks the README sentence holds them.
3. **The nearest-rank latency had no code in the repo.** Tasks row 6 and the Plan now say so: `summary.json`'s median and 90th percentile were computed once by the coordinator from the recording run's logs, by nearest rank (rank = ceil(p × n)) over each case's summed `model_call` latency, all 300 cases, escalations included, and the logs are not committed.
