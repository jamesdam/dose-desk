# 010. Evaluation harness and results table

- **Issue:** #11 · **Critical:** no · **Invariants:** 8, 9, 12 (and 1, 2, 7 kept) · **ADRs:** 0008, 0011
- **Approved:**

## Where things stand

- **Data.** S5a's 300 cases (`data/generated/`) with hand-labelled ground truth (`data/expected/generated/`, spec 007). Only `evals/` may read it (invariant 8).
- **No recordings for the generated cases.** CI replays only (invariant 12); a generated case run through the model stops at a replay miss.
- **Code-read path.** `assessByCode` (spec 009) points code at every booklet line that may record a dose, then `verify` and `decide` run with no model. At `f47f433` its outcome matched ground truth on all 300 cases, apart from the 60 unparsed-format cases. Those escalate `entry_unreadable`, which spec 007 counts as needless escalation. It made no critical error (spec 008, Verification).
- **Recorded model calls exist for the three demo cases only**, and they are hand-authored: their token counts are not real use.

## Decisions for the human

1. **Variants on cases with no recordings** (the key decision).
   - (a) **Run what needs no model, and label it.**
     - Variant 1: rules on each case's true structured history, inside the harness.
     - Variant 3: through `assessByCode`, labelled "full system, read by code (no model)".
     - Variant 2 and the model-read variant 3 appear as rows marked "not run: needs model recordings of the generated cases".

     No key, no spend, nothing leaves the machine, and CI runs it.
   - (b) **Record the model once over the 300 cases** in `record` mode, so variants 2 and 3 replay. This gives real token counts, and record-time latency from the run logs.
     - **Needs the project owner:** a key and spend. Masked synthetic text leaves the machine.
     - Every recording needs the committed-recording leak scan, and any prompt change means recording all 300 again (ADR 0008).
     - Variant 2 also needs a definition in this architecture (QUESTIONS.md).
   - (c) **Variants 2 and 3 on the three demo cases only.** n = 3, and their token counts are hand-authored, so neither the rates nor the cost would mean anything.
   - **Recommend (a) now.** It answers the issue's comparison, baseline against the full system, with every number traceable and reproducible. (b) is a follow-up issue if the owner wants model numbers. The table already has its rows, so only the rows change. (c) is ruled out.
2. **What variant 1 is scored against.** Its input is the clean history, so the injected problems never reach it.
   - (a) **The template's clean labels** (`evals/templates.ts`), compared per antigen: doses counted and plan status. Line ids don't apply.
   - (b) **The case's ideal outcome.** That would mark variant 1 wrong for problems it was never shown.
   - **Recommend (a).** The table states variant 1's input is "a record keyed perfectly by a person", and states the time that keying takes as not measured.
3. **Unit of abstention.**
   - (a) **Per case**, with spec 009's status rule applied to both the system's assessment and the expected file:
     - held where the truth is held: appropriate abstention;
     - held where the truth is settled: needless escalation;
     - settled where the truth is held: missed abstention, listed.
   - (b) Per verdict.
   - **Recommend (a):** it is what a nurse's queue feels, and the demo quotes cases. Verdict-level correctness is reported separately.

## Outcome and checks

`pnpm eval` writes `evals/results.md`: per variant, correct verdicts, critical errors (n, each listed), abstention, questions asked, and latency and cost, with every failure listed by case and line.

| # | PR | Acceptance check |
| --- | --- | --- |
| 1 | A | **Correct verdicts.** A verdict is correct when its status equals the expected status, or falls in the line's `accepted` set. A duplicate pair is scored only by its `jointly` statuses per antigen, never by each line's set alone; spec 007's five negative pairs fail. Plans are compared by status only (spec 007). |
| 2 | A | **Critical errors** (spec 007, decision 4): counting more doses of an antigen than the true history has, or a confident plan status that differs from the expected one. An escalated case has none. Each is listed with case, antigen, line(s), expected and got. Tests use small hand-made expected/assessment pairs, one per rule. |
| 3 | A | **Abstention** (decision 3) and **questions**: a question is right when its line equals the expected question line. A question where none is expected is listed, and so is a missing one. |
| 4 | B | **Variants** (decision 1). Variant 1 calls `assess` on entries built from each expected `history`, with no booklet and no model, and is scored as decision 2 says. Variant 3 runs `assessByCode` with no approvals. Rows that are not run say why. |
| 5 | B | **Latency and cost are reported, not invented.** The code paths make no model call, so model tokens are 0, and latency and cost show "not measured: no model call". In-process timing is left out of the file, because it changes run to run (invariant 9). Under option (b), token counts would come from the recordings and latency from record-time run logs. Cost in currency needs a sourced price per token, so until then it shows as "not measured". |
| 6 | B | **Deterministic output.** `pnpm eval` gives the same bytes twice: fixed case order, no timestamps or timings, and one newline at the end. An `evals/` test regenerates the table and compares it with the committed `evals/results.md`. |
| 7 | B | **Boundaries.** Only `evals/` reads `data/expected/` (the existing guards cover the new files). The run needs no key and makes no network call (the test setup's `fetch` block). Datasets (a) and (c) are not scored here: the table names the rule tests and the 15 adapted CDSi cases that `pnpm check` enforces, with links. Demo CLI stdout is unchanged. |

## Plan

- **Approach.** `evals/score.ts` is pure: it takes an assessment and an expected file and returns the metrics and failures. `evals/results.ts` runs the variants over `index.json`'s cases in order, scores each case and renders Markdown. The `eval` script runs it.
- **Reuse:**
  - `assess` and `assessByCode`;
  - spec 009's case status rule, `statusOf` in `src/server/ops.ts`, exported for its second use. The expected file gets the same rule over its labels, in `evals/score.ts`: held when any verdict or plan is `needs_review`, a question is expected or a pair is recorded;
  - the template labels and `evals/tree.ts`;
  - `node:fs`, and Markdown tables written as plain strings.
  - Hand-written: the scoring, since no library knows decision 4.
- **New dependencies:** none.
- **Out of scope:**
  - recording the model and variant 2 (decision 1b, a follow-up);
  - scoring datasets (a) and (c) beyond linking their passing tests;
  - cost in currency;
  - S5c's approval rerun scored against `approvals` in the expected files;
  - charts.
- **Split** (the generated `results.md` is excluded from the counts):
  - **PR A, scoring:** checks 1–3, `evals/score.ts` and its tests, about 350 lines.
  - **PR B, variants and table:** checks 4–7, `evals/results.ts`, the script, the committed table and its match test, about 250 lines.

## Tasks

Test-first; tasks in the same group touch disjoint files.

| # | PR | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- | --- |
| 1 | A | Correct verdicts with accepted sets and `jointly` pairs; plans by status (check 1; `evals/score.ts`, `evals/score.test.ts`) | A1 | | [ ] |
| 2 | A | Critical errors by dose count and confident plan, each listed (check 2) | A1 | | [ ] |
| 3 | A | Case-level abstention and questions (check 3) | A1 | | [ ] |
| 4 | B | Variant 1 on the true histories, against the template labels; variant 3 by code; rows not run (check 4; `evals/results.ts`, `evals/results.test.ts`) | B1 | | [ ] |
| 5 | B | Rendering with latency and cost as "not measured"; `pnpm eval`; committed `evals/results.md` matching a fresh run (checks 5–7) | B2 | | [ ] |

## Spec review

## Verification

## Code review
