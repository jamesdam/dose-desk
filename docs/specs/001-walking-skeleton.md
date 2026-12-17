# 001. Walking skeleton: `hard-01` from booklet text to assessment

- **Issue:** #2 · **Critical:** yes · **Invariants:** 1, 3, 9, 12 · **ADRs:** 0001, 0002, 0005, 0006, 0007, 0008, 0011
- **Approved:** project owner, 2026-12-17. Decisions: 1 (a) whole line, 2 (c) baseline only, 3 (a) escalate.

## Decisions for the human

1. **How the model points at a dose entry.** Options:
   - (a) the source, the line number and the exact text of that whole line;
   - (b) character offsets plus the quoted text;
   - (c) the quoted text only, which code then searches for.

   **Recommend (a):** one equality check proves "verbatim" and "whole entry", and identical lines stay distinct. It has a cost, which the plan pays: the `Priorix`/`Priorix-Tetra` guard moves to the product matcher, entries code can't read must escalate, and pointers are de-duplicated.
2. **Dose 1 (L3) while R2 is the only rule.** Options:
   - (a) `counts`, citing R2;
   - (b) `needs_review`, with a reason no rule produced;
   - (c) a dated baseline only, with no verdict.

   **Recommend (c):** R2 (NCIS Q5) proves the interval, not that dose 1 itself counts. L3 is still evidence for L4's interval. S2b gives it a verdict, once the age rules exist.
3. **A case with more than one ambiguous date.** Options:
   - (a) escalate it as `too_many_ambiguous`;
   - (b) build the full product of worlds now, with the 4096 cap and a minimal `splitBy`.

   **Recommend (a):** `hard-01` has one ambiguous date. (b) is S2b work, and it would ship untested combinatorics.

The dose 1 date format is settled as `11 Feb 2025`: both reviewers accepted it, and it keeps exactly one ambiguous fact.

## Outcome and checks

`pnpm cli assess hard-01` runs the hard case from booklet text to a typed assessment, with no UI and no API key.

| # | Acceptance check (command or observable behaviour) |
| --- | --- |
| 1 | **First failing test.** `pnpm cli assess hard-01` exits 0 and prints `kind: "assessed"`, with `rulesEvaluated: [R2 v1]`. L3 appears as an entry with reading `2025-02-11` and no verdict. Measles, mumps and rubella for L4 are `needs_review`, with `splitBy: ["date:S1-L4"]` and two readings: `2025-03-04` (21 days, `does_not_count`) and `2025-04-03` (51 days, `counts`). |
| 2 | Inv. 3 `[ambiguity-escalates]`, on `assess` with inline lines: with L4 `04/05/2025`, both readings count, so the verdict is `counts`. It keeps both readings and has no `splitBy`. A second ambiguous date gives `escalated/too_many_ambiguous`. |
| 3 | Inv. 9 `[deterministic]`: two runs give byte-identical stdout, as do recordings with the L4 pointer duplicated or the pointer order reversed. |
| 4 | Inv. 12 `[replay-no-key]`: the CLI passes when spawned with a minimal explicit environment (no key variables). With one message changed, it prints the missing hash to stderr and exits non-zero. No live client exists. |
| 5 | Inv. 1 `[verdict-ignores-model-claims]`: in a temporary copy of the recording under the original hash, changed claimed dates, verdicts and narrative leave stdout byte-identical. In the same copy, a quote that isn't verbatim or isn't the whole line gives `escalated/pointer_rejected`. Dropping L4 gives `escalated/coverage_gap` with `lines: ["S1-L4"]`, which proves the copy was read. In `verify`'s tests, a whole-line pointer at `MMRV Priorix-Tetra 03/04/2025` gives `entry_unreadable`. |
| 6 | `pnpm check` passes, and CI's ground-truth step finds no `data/expected` reference under `src/`. |

## Plan

- **Approach.**
  - `cli.ts` takes `assess <case>`, plus `--cases <dir>` (default `data/cases`), so tests can run on temporary copies.
  - The booklet adapter gives lines `S1-Ln`.
  - Masking replaces each exact identity value with `[REDACTED]` in place, never adding or removing a line.
  - The request is `{ model, system, tools: [], messages }` in that order (ADR 0008). Its SHA-256 is the replay key.
  - The response is checked by a type guard. Pointers are de-duplicated by `LineId` and sorted by code.
  - A pointer is accepted only if its text equals the masked line with that id. Dates and products are then read from the original line.
- **Readable entry.** An accepted entry has exactly one approved product token and exactly one date-like match with at least one valid reading; otherwise the case gets `escalated/entry_unreadable`.
  - A product token is delimited only by whitespace or the line ends, so `Priorix-Tetra` is not `Priorix`.
  - A date-like match is a run of digit groups joined by `/`, `.` or `-`, or a standalone four-digit number. This is broader than the parser.
  - **Coverage:** every date-like match in the source must lie in an accepted entry; otherwise the case gets `escalated/coverage_gap`, with the line ids.
- **Decision.** More than one ambiguous date gives `escalated/too_many_ambiguous` (decision 3). Otherwise, R2 runs per antigen and per reading of the single ambiguous date (ADR 0005).
  - Agreeing readings settle the verdict.
  - Readings that disagree give `needs_review` with `splitBy: [that date]`.
  - The earliest entry per antigen is a baseline (decision 2).
- **Contract.** Every assessment, escalations included, prints to stdout with exit 0. A replay miss prints to stderr with a non-zero exit.
- **Amended after code review.**
  - S1 judges one pair per antigen. More than two entries, or a same-day pair in any reading, give `escalated/series_unsupported`. A dose order that depends on a reading gives `escalated/order_ambiguous`.
  - Both verdict outcomes carry `readings: { line, date, intervalDays, outcome }[]`: one item per reading of the pair's ambiguous entry (`line` names it), or one item for the later dose.
  - Coverage also flags unpointed lines with an approved product token or an English month name.
- **Assessment shape** (references only, in a fixed order, ready for ADR 0011's trace):
  - The top level is either `{ kind: "assessed", rulesEvaluated, entries, verdicts }` or `{ kind: "escalated", reason: "pointer_rejected" | "coverage_gap" | "entry_unreadable" | "too_many_ambiguous" | "series_unsupported" | "order_ambiguous", lines }`.
  - An entry is `{ line, product: KnowledgeRef, antigens, readings }`.
  - A verdict is `{ line, antigen, previous: LineId, rule: RuleRef }` plus one of two outcomes:
    - `{ status: "counts" | "does_not_count", readings }`;
    - `{ status: "needs_review", splitBy, readings }`, with `readings` as amended above.
  - S2b adds `trace` from these references, and verdicts for baselines.
- **Knowledge** (readonly, in the shape S2a reuses). Each item has a key `{ id, version }`, a source, a status and an approval `{ role: "medical lead", basis, date, simulated: true }`.
  - **R2 v1:** `minIntervalDays: 28`. Source: NCIS p3 Q5, "2-dose series at least 4 weeks apart".
  - **Priorix v1:** measles, mumps and rubella. Source: the US FDA package insert, section 1 ([PDF](https://www.fda.gov/media/189623/download)): "PRIORIX is a vaccine indicated for active immunization for the prevention of measles, mumps, and rubella in individuals 12 months of age and older." The source states the product's content, not Singapore policy.
- **Reuse.**
  - `node:crypto` `createHash`, `node:util` `parseArgs`, `node:fs/promises` and `node:child_process` (in tests);
  - `Date.UTC` and `toISOString`;
  - `JSON.stringify` on objects built in a fixed order;
  - Node's built-in TypeScript type stripping (`engines >=22.18`; tsconfig `allowImportingTsExtensions` and `erasableSyntaxOnly`).

  **Hand-written:**
  - the date parser, because no library returns every reading, and `Date.parse` varies by engine;
  - the response guard (~20 lines), because no schema library is approved.
- **New dependencies:** none.
- **Fixture** (`data/cases/hard-01/`):
  - `booklet.txt`: L1 has the synthetic name and ID, L2 is a header, L3 is `MMR Priorix 11 Feb 2025` and L4 is `MMR Priorix 03/04/2025`;
  - `identity.json`;
  - one hand-authored recording, whose model id is `hand-authored`.
  - `data/expected/hard-01.json` is for the S5d harness only.
- **Out of scope:**
  - age rules, the other NCIS rules (R1, R3–R7) and P1–P4;
  - alias statuses and `unsupported` (S2a);
  - answers, the trace, world products and the cap (S2b);
  - other sources and the DOB;
  - tools, pattern masking, the leak scan, the step budget and the run log (S3);
  - the record and live modes;
  - dismissals and multi-line entries.

## Tasks

Groups run in order (0 → D); tasks within a group touch disjoint files. Every commit passes `pnpm check`: tests for unbuilt code are committed as `test.fails`, with the red assertion recorded here, and flipped in task 10.

| # | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- |
| 1 | `src/types.ts` (types only: `LineId`, `Reading`, refs, pointer, request, assessment union); fixtures; `cli` script, tsconfig and engines; `test/hard-01.test.ts` (check 1, spawns the CLI) as `test.fails` | 0 | `execFileSync`: Cannot find module `src/cli.ts` (committed as `test.fails`) | [x] |
| 2 | `src/data/dates.ts`: readings for `NN/NN/YYYY` and `D Mon YYYY`, invalid dates dropped, day = month gives one reading; date-like matcher | A | Cannot find module `src/data/dates.ts` | [x] |
| 3 | `src/data/booklet.ts`: text → `S1-Ln` lines (CRLF-safe) | A | Cannot find module `src/data/booklet.ts` | [x] |
| 4 | `src/knowledge/rules.ts`, `products.ts`: R2 and Priorix records; whitespace-delimited product match (`Priorix-Tetra` no match) | A | Cannot find module `src/knowledge/products.ts` | [x] |
| 5 | `src/agent/replay.ts`: request hash → recording file; a miss throws, naming the hash | A | Cannot find module `src/agent/replay.ts` | [x] |
| 6 | `src/agent/request.ts` (owns the request builder): exact masking in place, ordered request; test plants both identity values and asserts none remain and the line count is unchanged | B | Cannot find module `src/agent/request.ts` | [x] |
| 7 | `src/decide/verify.ts`: guard, de-duplicate and sort, whole masked-line equality, entry readability, coverage (an unpointed ISO date fails); one test per escalation reason | B | Cannot find module `src/decide/verify.ts` | [x] |
| 8 | `src/decide/assess.ts`: baseline, R2 per antigen and reading (27 days `does_not_count`, 28 and 51 `counts`, citing NCIS Q5), settling with all readings, `needs_review` outcome per reading, `too_many_ambiguous`; `test/invariants/ambiguity-escalates.test.ts` (check 2) | C | Cannot find module `src/decide/assess.ts` | [x] |
| 9 | `test/invariants/` `verdict-ignores-model-claims`, `deterministic`, `replay-no-key` (checks 3–5 via the CLI on temporary case copies) as `test.fails` | C | no CLI yet: `expected 1 to be +0` (exit status), `Unexpected end of JSON input` (empty stdout), stderr not matching `No recording for request …`; committed as `test.fails` | [x] |
| 10 | `src/run.ts`, `src/cli.ts`: load → request → replay → verify → assess → print; flip every `test.fails`; all green | D | after wiring, before the recording: `No recording for request 3baf6fb7…` (exit 1); then all 8 `test.fails` flipped to `test` | [x] |
| F1 | Review fix: check every pointer before de-duplicating (verification C, review 2) | fix | `expected { kind: 'verified', …(1) } to deeply equal { kind: 'escalated', …(2) }` for `[partial L4, L3, L4]` | [x] |
| F2 | Review fix: one pair per antigen; more than two entries or a same-day pair escalate as `series_unsupported` (review 1) | fix | `expected { kind: 'assessed', …(3) } to deeply equal { kind: 'escalated', …(2) }` for three entries and for a same-day pair | [x] |
| F3 | Review fix: reading-dependent dose order escalates as `order_ambiguous` instead of throwing (review 4) | fix | `Error: Dose order for measles depends on how a date is read` thrown for `03/04/2025` and `20 Mar 2025` | [x] |
| F4 | Review fix: settled and `needs_review` verdicts carry the same `readings: { line, date, intervalDays, outcome }[]` (review 3) | fix | settled verdict `expected { line: 'S1-L2', …(5) } to match object { line: 'S1-L2', …(3) }` (it listed only `2025-06-20`); hard-01 items lacked `line` | [x] |
| F5 | Review fix: coverage also flags unpointed lines with an approved product token or an English month name (review 5) | fix | `expected { kind: 'verified', …(1) } to deeply equal { kind: 'escalated', …(2) }` with `MMR Priorix 5 Mar 25` and `MMR Priorix 3rd April` unpointed | [x] |

## Spec review

Two reviews (A, B), both "approve with changes". All critical and important points were applied:

- A-C1 / B-small: dose 1 has no R2 verdict and becomes a baseline (decision 2). Priorix cites a primary source, and the records carry key, basis, role, date and marker.
- A-C2 / B-I2: each `needs_review` reading carries its interval and outcome; the agreeing case is `04/05/2025`. Minimal `splitBy` is trivial with one ambiguous date (decision 3).
- A-C3 / B-C1: whitespace-delimited product tokens; check 5 tests the whole `Priorix-Tetra` line.
- B-C2: the `entry_unreadable` escalation, with one test per cause.
- B-C3: date-like matching is broader than the parser; an unpointed ISO date fails coverage.
- B-C4: pointers are de-duplicated and sorted; check 3 duplicates and reverses them.
- B-I1: settled verdicts keep all readings.
- A-C3 / B-I3: one naming scheme (`escalated` + reason; dose statuses) and the stdout/exit contract.
- B-I4: masking keeps line ids; equality is checked on the masked line and parsing uses the original.
- A-4: ordered ADR 0008 request; miss on one changed message; mutation in a temporary copy under the original hash, with a dropped pointer as control; masking is tested with both values planted.
- B-small: the no-key test spawns with a minimal explicit environment.
- A-5 / B-I5: shared types in task 1; `test.fails` keeps commits green; invariant tests come before wiring; the request builder is owned by task 6; verify moved after its inputs; R2 boundaries are tested where the rule runs.
- B-I2 alternative / A-5: escalating cases with more than one ambiguous date is raised as decision 3.

## Verification

Run at 82be3a0 by an independent verifier. `$pkg`, `$search` and `$vcs` are the package runner, text search and version control; `$run` is `src/cli.ts assess hard-01 --cases <temporary copy>` with only PATH and HOME set.

| # | Check | Commands | Output (trimmed) | Pass/Fail |
| --- | --- | --- | --- | --- |
| 1 | Hard case without a key | `$pkg cli assess hard-01` | Exit 0, assessed, R2 v1 only. L3 baseline 2025-02-11, no verdict. L4 measles, mumps and rubella each needs_review, splitBy ["date:S1-L4"]. 2025-03-04 gives 21 days, does_not_count. 2025-04-03 gives 51 days, counts. | Pass |
| 2 | Agreeing readings and second ambiguity | `$run` with L4 04/05/2025, then separately with L3 01/02/2025 and original L4 | All three count with 2025-04-05 and 2025-05-04, no splitBy. Second case escalated/too_many_ambiguous [S1-L3, S1-L4]. Both exit 0. | Pass |
| 3 | Determinism | `$run` twice, append identical L4, separately reverse original pointers | All four stdout streams identical to check 1, 2,141 bytes each, exit 0. | Pass |
| 4 | No key and missing replay | `$run` unchanged, then prefix L3 with `Updated ` without adding a recording | Hit exits 0. Miss exits 1, empty stdout, stderr includes `No recording for request b8606cf1ec122084538d77daba67a33f0301625e7ecb69df3a5aad03a5cbf24b`. Replay reads local files only. | Pass |
| 5 | Claims and evidence | `$run` after each separate edit under the original key. Change both claims to 2030-01-01 and does_not_count plus new narrative, append ! to L4 quote, remove MMR prefix from quote, drop L4 pointer. Then use whole line `MMRV Priorix-Tetra 03/04/2025` with matching recording. | Changed claims give identical stdout. Escalations in order are pointer_rejected, pointer_rejected, coverage_gap, entry_unreadable, each [S1-L4]. All exit 0. | Pass |
| 6 | Clean install, full checks and isolation | `$pkg install --frozen-lockfile && $pkg check`, `$search -rFn data/expected src` | Lockfile up to date. Type, lint and formatting checks passed. 12 files passed, 29 tests passed. Search exit 1, no matches. | Pass |
| A | Masking at replay boundary | `buildRequest(bookletLines(text), identity)`, serialize request and compare SHA-256 to recording key | Both values present in source, zero present in request, two redactions. Matching key 3baf6fb702fea4944e8b331f81eb01f42e1eef68982d6e69e907c84c32153683. | Pass |
| B | Test history and red evidence | `$vcs log -10 --name-only`, inspect Tasks diffs and task 10 test changes | Tasks 1–8 include tests in the same commit. Task 9 adds tests before wiring. Task 10 activates eight earlier tests. All ten rows record red evidence, including missing modules for 1–8. | Pass |
| C | Conflicting pointers, additional check | `$run` with [partial L4, L3, full L4], then reverse that exact list | First assessed, 2,141 bytes. Reversed gives escalated/pointer_rejected [S1-L4], 88 bytes. Both exit 0. | Fail → **fixed** in 0605835; test `verify.test.ts` › "a bad pointer is rejected even when a good pointer to the same line comes before or after it" |

## Code review

Verdict: **APPROVE WITH CHANGES → fixed.**

- 1 (critical), third dose judged against a dose that did not count: one pair per antigen; more than two entries or a same-day pair escalate as `series_unsupported`; the open questions are in QUESTIONS.md for S2b (F2, 7b8e300).
- 2 (critical), pointer order changes the outcome: every pointer is checked before de-duplication (F1, 0605835).
- 3, `readings` means two things: one list shape for both outcomes, stated on the `IntervalReading` type (F4, 235e3e6).
- 4, reading-dependent order throws: it escalates as `order_ambiguous` on stdout with exit 0 (F3, 6740db2).
- 5, coverage misses dose lines: product tokens and month names also count as uncovered (F5, 0dfb080).
