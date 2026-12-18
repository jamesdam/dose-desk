# 010. Evaluation harness and results table

- **Issue:** #11 · **Critical:** no · **Invariants:** 8, 9, 12 (and 1, 2, 7 kept) · **ADRs:** 0008, 0011
- **Approved:** coordinator, delegated by project owner, 2026-12-18. Decisions: 1a (no recordings; code-read row labelled, model rows not run), 2 (SPEC.md's wider critical error), 3 as revised, and the review decisions as recorded.

## Where things stand

- **Data.** S5a's 300 cases (`data/generated/`) with hand-labelled ground truth (`data/expected/generated/`, spec 007). Only `evals/` may read it (invariant 8).
- **No recordings for the generated cases.** CI replays only (invariant 12); a generated case run through the model stops at a replay miss.
- **Code-read path.** `assessByCode` (spec 009) points code at every booklet line that may record a dose, then `verify` and `decide` run with no model, and no investigation step.
  - 60 cases are in an unparsed format and escalate `entry_unreadable`. Of those, 44 have a settled truth; 16 already need review (7 by P4, 4 by P3, 5 by P1).
  - The other 240 matched ground truth at `f47f433` (spec 008, Verification).
- **Recorded model calls exist for the three demo cases only**, and they are hand-authored: their token counts are not real use.

## Decisions for the human

1. **Variants on cases with no recordings** (the key decision).
   - (a) **Run what needs no model, and name it for what it is.** Two rows are measured:
     - "Variant 1: rules on a structured record built from the synthetic ground truth" (renamed at PR B verification: the record is built from ground truth, so the table claims nothing about data entry by a person), which runs `assess` on each case's true history inside the harness;
     - "Code-read assessment (no model)", which runs `assessByCode`.

     Two rows are not run, each naming its blockers:
     - "Variant 2: extraction and reconciliation, no investigation policies". There is no switch that separates the policies from `decide`, and the generated cases have no recordings.
     - "Full system (variant 3)". The generated cases have no recordings.

     No key, no spend, nothing leaves the machine, and CI runs it.
   - (b) **Record the model once over the 300 cases** in `record` mode, so the model-read rows replay with real token counts and record-time latency from the run logs.
     - **Needs the project owner:** a key and spend. Masked synthetic text leaves the machine.
     - The 300 recordings need the committed-recording leak scan, and any prompt change means recording them again (ADR 0008). Variant 2 still needs its policy separation defined.
   - (c) **Model variants on the three demo cases only.** n = 3, and their token counts are hand-authored. Ruled out.
   - **Recommend (a) now, and (b) as a follow-up issue if the owner wants model numbers.**
   - **The rows do not compare.** The table says: "Variant 1 reads a perfect structured record and the code-read assessment reads the corrupted booklets; their targets differ, so this table does not show a performance gain." The same sentence goes into #12's notes, for the demo that quotes this table.
2. **Critical errors.** *Decided by the coordinator, delegated by the project owner, 2026-12-18:* the headline uses SPEC.md's wording, a wrong confident verdict, which is wider than spec 007's decision 4.
   - A critical error is any confident verdict or confident plan status that differs from the expected one. Duplicate pairs are matched jointly first. A status is confident when it isn't `needs_review`: a verdict's `counts`, `does_not_count` or `extraneous`, and a plan's `due` or `complete` (PR A code review, finding 2: `extraneous` is a decision, and a surplus call on a conflict line is as wrong as a count).
   - Decision 4's overcount test also applies: more doses of an antigen counted than the true history has.
   - **A duplicate pair is judged once per antigen** (PR A code review, finding 1): both lines confident and outside `jointly` is critical at the pair, since each line's accepted set holds every status. That covers `does_not_count` on both lines, and `counts` on both where the history holds enough doses to hide the overcount. One line confident and one held, such as `does_not_count` and `needs_review`, is wrong but not critical: no dose is confidently lost or doubled while a line waits for a person (coordinator, delegated by the project owner).
   - A confident plan against an expected `needs_review` is critical, even on a held case.
   - A confident verdict where ground truth has no item is critical (PR A code review, finding 3): on a recollection line (invariant 4), or for an antigen the line's product doesn't hold.
   - The headline n is the number of distinct affected cases. Every violation is listed separately.
   - **Why wider:** decision 4's two tests alone pass three kinds of error:
     - counting a 15-day second dose, which stays within the doses given;
     - rejecting a valid dose;
     - confidently deciding one line of a conflict while its plan stays open.
3. **Abstention: queue status, with the escalations kept apart.**
   - Per case, through spec 009's `statusOf` on the assessment and the same rule over the expected labels:
     - appropriate abstention;
     - needless review;
     - missed abstention (listed).
   - Whole-case escalation is counted apart from assessed review. All 60 unreadable cases are listed, with the 44 / 16 breakdown above.
   - A needless plan review is flagged on its own, even when a duplicate pair already holds the case (QUESTIONS.md, "Plans beside a duplicate").
   - **Recommend** this: it is what a nurse's queue feels, and it doesn't hide escalations behind correct cases.

## Outcome and checks

`pnpm eval` writes `evals/results.md`. Per row it gives correct verdicts, critical errors (n cases, each violation listed), abstention, questions asked, model calls, and processing time and cost, with every failure listed by case and line.

| # | PR | Acceptance check |
| --- | --- | --- |
| 1 | A | **Matching and correct verdicts.** Each expected (line, antigen) is one item, and each expected plan one item.<br>• A verdict is correct when its status equals the expected one, or falls in the line's `accepted` set.<br>• A duplicate pair is one item per antigen, scored only by `jointly`; spec 007's five negative pairs fail.<br>• **Unsupported lines** (60 cases with an unknown alias): matched by line to an `unsupported` entry. Correct only if no verdict credits any antigen on that line. Its expected antigens count as its items.<br>• Expected items with no verdict are "not returned", apart from correct ones. An escalated case returns none.<br>• Unexpected or repeated verdicts and plans are listed, in both directions.<br>• Proposed pairs are compared with the expected `pairs` directly: missing and extra pairs are listed, since dropping a conflict link can leave queue status unchanged. |
| 2 | A | **Critical errors** (decision 2). Tests, each with a small hand-made expected/assessment pair:<br>• a 15-day second dose counted;<br>• a valid dose rejected;<br>• one conflict line decided confidently;<br>• a confident plan against an expected review on a held case;<br>• an overcount;<br>• a duplicate within `jointly`, not critical;<br>• two violations in one case: n = 1 case, two listed. |
| 3 | A | **Abstention and questions** (decision 3). `statusOf` is exported from `src/server/ops.ts` for this second use. Escalated cases are counted and listed apart. A needless plan review is flagged even on a held case. A question is right when its line equals the expected question line; an extra or a missing question is listed. |
| 4 | B | **Rows** (decision 1). Variant 1 calls `assess` on entries built from each expected `history`, with no booklet, no model, and no answers or travel. It is scored against the clean labels, matched by history position and antigen:<br>• the template's labels for a free template;<br>• for the two pinned templates, new hand-written clean labels of the true reading and its plans, in `evals/templates.ts`, written from the rules table and never from the engine.<br>A test shows both pinned templates give no question and no pair in variant 1, and that swapping the two verdicts of `mmr-gap-too-short` fails. The code-read row runs `assessByCode` with no approvals. Rows not run name their blockers. |
| 5 | B | **Calls, time and cost are not invented.** Model calls are counted: 0 on both measured rows. Processing time is "not measured": it changes run to run, so it stays out of the file (invariant 9). Cost in currency is also "not measured" (no sourced price per token). Under 1b, tokens would come from the recordings and latency from record-time run logs. |
| B-R1 | B | PR B code review, finding 1: an expected verdict carrying both a status and an accepted set is refused, and only the checked projection is returned (`evals/results.ts`, `evals/results.test.ts`) | B1 | `evals/results.test.ts`: `promise resolved "{ template: 'teen-catch-up', …(10) }" instead of rejecting`: gen-001 with `accepted: ['does_not_count']` added beside its `counts` verdict was accepted | [x] |
| B-R2 | B | PR B code review, finding 2: a test fails on any model invocation, replay included, during either row, counted where every model is built (`evals/no-model.test.ts`) | B2 | It passes on the rows as built, so the red is a mutation: the code-read row run through `runCase` in replay failed `evals/no-model.test.ts` with `Error: A model was built during a row of the results table` | [x] |
| B-R3 | B | PR B code review, finding 3: beside the totals, the table states how many templates the cases reuse, that a duplicate pair is one item per antigen and that a correctly unsupported entry is credited without antigen verdicts (`evals/results.ts`, `evals/results.md`) | B2 | `evals/results.test.ts`: `expected '# Evaluation results…' to contain 'The 300 cases reuse 14 templates, so …'` | [x] |
| B-V1 | B | PR B verification, step 3: an expected file with a JSON syntax error fails naming itself (`evals/results.ts`, `evals/results.test.ts`) | B1 | `evals/results.test.ts`: `expected [Function] to throw error matching /gen-998\.json/ but got 'Expected property name or '}' in JS…'` | [x] |
| B-V2 | B | PR B verification, step 4: the code-read section heads its list "Mismatches among assessed cases", so it can't read as no failures over all the cases (`evals/results.ts`, `evals/results.md`) | B2 | `evals/results.test.ts`: `Target cannot be null or undefined` (no "Mismatches among assessed cases" heading; the lists were headed "Failures") | [x] |
| B-V3 | B | PR B verification, step 4: variant 1 is "rules on a structured record built from the synthetic ground truth", claiming nothing about human data entry (`evals/results.ts`, `evals/results.md`, the spec) | B2 | `evals/results.test.ts`: `expected '# Evaluation results…' to contain '| Variant 1: rules on a structured re…'`, and the table matched `/keyed|by a person/` | [x] |
| B-V4 | B | PR B verification, step 4: the opening says only that a test checks the file equals a fresh run (`evals/results.ts`, `evals/results.md`) | B2 | `evals/results.test.ts`: `expected '# Evaluation results…' to contain 'A test checks that this file equals a fresh run.'` (the sentence went on to say the file is never edited by hand) | [x] |
| 6 | B | **Deterministic output.** The table renders to memory: fixed case order, no timestamps or timings, one newline at the end. `pnpm eval` writes it. A test renders it fresh and compares the bytes with the committed `evals/results.md`, untouched, before anything is written. |
| 7 | B | **Boundaries.**<br>• Only `evals/` reads `data/expected/`; the existing guards cover the new files.<br>• No key and no network call: the test setup's `fetch` block.<br>• The rule tests and the 15 adapted CDSi cases (datasets a and c) are linked as enforced by `pnpm check`, not scored.<br>• Demo CLI stdout is unchanged. |

## Plan

- **Approach.** `evals/score.ts` is pure: one assessment and one expected file in, items, failures and the case's queue status out. `evals/results.ts` runs the rows over `index.json`'s cases in order, scores them and renders Markdown; the `eval` script writes it.
- **Reuse:**
  - `assess`, `assessByCode` and `statusOf`;
  - the template labels and `evals/tree.ts`;
  - `node:fs`, with Markdown written as plain strings.
  - Hand-written: the scorer (no library knows these rules), and the pinned clean labels (ground truth by hand, spec 007 decision 1).
- **New dependencies:** none.
- **Out of scope:**
  - recording the model, variant 2 and the full system (decision 1b, a follow-up);
  - scoring datasets (a) and (c);
  - cost in currency;
  - scoring the approval rerun against the expected `approvals`;
  - charts.
- **Split** (the generated `results.md` is excluded):
  - **PR A, scorer:** checks 1–3 and the `statusOf` export; about 450 lines, two-thirds of them tests.
  - **PR B, rows and table:** checks 4–7, the pinned clean labels and the baseline fixtures; about 350 lines.

## Tasks

Test-first, in order: each task has its own red assertion and its own commit at green. Tasks 1–3 share the scorer and its tests, so they run one after another.

| # | PR | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- | --- |
| 1 | A | Matching: items, `accepted`, `jointly`, unsupported lines, not returned, unexpected and repeated, pairs (check 1; `evals/score.ts`, `evals/score.test.ts`) | A1 | `evals/score.test.ts`: `Cannot find module './score.ts'`; no scorer existed | [x] |
| 2 | A | Critical errors and the case count (check 2) | A2 | `evals/score.test.ts`, all seven decision 2 examples: `expected undefined to deeply equal [ { …(5) }, { …(5) }, { …(5) } ]` (15-day dose), `TypeError: Cannot read properties of undefined (reading 'map')` (rejected dose, conflict line), `… (reading 'filter')` (confident plan on a held case), `expected undefined to deeply equal [ { kind: 'overcount', …(4) }, …(2) ]`, `expected undefined to deeply equal []` (duplicate within `jointly`), `Target cannot be null or undefined` (two violations); no `critical` existed. The task 1 escalation test now also expects `critical: []` | [x] |
| 3 | A | Queue status through the exported `statusOf`, escalations apart, plan reviews, questions (check 3; also `src/server/ops.ts`) | A3 | `evals/score.test.ts`: `expected undefined to deeply equal { status: 'needs_review', …(2) }` (queue), `expected undefined to deeply equal { status: 'escalated', …(2) }` (escalation apart), `Cannot read properties of undefined (reading 'abstention')` (plan reviews), `expected [ undefined, [] ] to deeply equal [ { expected: 'S1-L4', …(1) }, [] ]` (questions). The task 1 escalation test now also expects the new fields | [x] |
| R1 | A | PR A code review, finding 1 (critical): a duplicate pair is judged once per antigen for severity; both lines confident and outside `jointly` is critical at the pair, and one line held is wrong only (`evals/score.ts`, `evals/score.test.ts`) | A2 | `evals/score.test.ts`: `expected [] to deeply equal [ { …(5) }, { …(5) }, { …(5) } ]` for both lines rejected and for both counted with a three-dose history. The one-dose overcount test now filters to the overcount, since the pair rule also lists the doubled dose | [x] |
| R2 | A | PR A code review, finding 2: a verdict is confident when its status isn't `needs_review`, so `extraneous` is; tested on the gen-017 conflict line (`evals/score.ts`, `evals/score.test.ts`) | A2 | `evals/score.test.ts`: `expected [] to deeply equal [ { kind: 'confident verdict', …(4) } ]` (gen-017's first conflict line returned `extraneous`, its plan still `needs_review`) | [x] |
| R3 | A | PR A code review, finding 3: a confident verdict with no expected item, on a lead or for an antigen the product doesn't hold, is critical as well as unexpected (`evals/score.ts`, `evals/score.test.ts`) | A2 | `evals/score.test.ts`: `expected [] to deeply equal [ { kind: 'confident verdict', …(4) } ]` for `does_not_count` on `S2-L1` and for varicella on an MMR line | [x] |
| 4 | B | Pinned clean labels; variant 1 on the true histories, matched by position and antigen; the code-read row; rows not run (check 4; `evals/templates.ts`, `evals/results.ts`, `evals/results.test.ts`) | B1 | `evals/results.test.ts`: `Cannot find module './results.ts'`; no rows existed. The pinned templates had no clean labels | [x] |
| 5 | B | Rendering with calls, time and cost; `pnpm eval`; committed `evals/results.md` compared fresh before any write (checks 5–7) | B2 | `evals/results.test.ts`: `TypeError: renderResults is not a function` in `beforeAll`, so the comparison with the committed file and the table's wording tests were both skipped; no renderer, script or committed table existed | [x] |

## Spec review

REQUEST CHANGES, six findings, all applied:
1. **The clean baseline would have been marked wrong on pinned cases** (critical). Clean labels for the true reading are added by hand in `evals/`, matched by history position and antigen, with tests for both pinned templates and a verdict swap (check 4).
2. **Critical errors could read zero over wrong confident verdicts** (critical). The coordinator chose SPEC.md's wider definition, which keeps decision 4's tests. n counts cases, and every violation is listed (decision 2, check 2, QUESTIONS.md).
3. **Abstention hid unreadable cases and plan holds.** Escalations are kept apart, with all 60 listed and the 44 / 16 breakdown. Unreturned verdicts are kept apart from correct ones, and plan reviews are flagged (decision 3, check 3).
4. **Unknown aliases had no comparison rule.** Unsupported lines are matched by line and denominators are defined. Missing, unexpected and repeated items are listed both ways, and pairs are compared directly (check 1).
5. **The rows overstated coverage.** The measured row is "Code-read assessment (no model)", and "Full system" is the unrun row. Variant 2 names both blockers. The table says its rows have different targets (also in #12). Zero calls are kept apart from unmeasured time and cost, and the committed file is compared before any write (decision 1, checks 5, 6).
6. **Tasks 1–3 weren't disjoint.** They are sequenced with separate reds and commits. The baseline fixtures are in B, and the `statusOf` export in A (Tasks).

## Verification

**PR A**, run at `659fa32` by an independent verifier against `main` at `26e4a44`; no key, no model, no network.

| # | Check | Commands | Output (trimmed) | Pass/Fail |
| --- | --- | --- | --- | --- |
| 1–3 | Scorer over all 300 cases | Scratch script: `assessByCode` on every generated case, then the scorer | 0 critical cases; 159 appropriate holds, 81 settled, 0 needless, 0 missed; 60 escalated (44 settled truth, 16 held); 10 questions of 10 expected. | Pass |
| 1 | Hand scoring | Ten cases scored by hand from booklet, expected file and engine output (two each: clean, ambiguous date, unknown alias, duplicate, conflict), without the scorer's code | No disagreement with the scorer, item by item. | Pass |
| 2 | Injected faults | Five faults in the engine output: a flipped `counts`, a held plan set to `due`, a conflict line counted, a duplicate counted twice, a valid dose rejected | Each reported critical with its case and line. | Pass |
| - | Full check and parity | `pnpm check`; `cmp` against `main` | 604 tests; demo stdout byte-identical. | Pass |

After the review fixes, at `239ad80`: `pnpm check` exits 0 (610 tests); the scratch run over 300 cases is unchanged (0 critical cases).

**PR B**, run at `9e759c7` by an independent verifier in scratch copies against `main` at `cf79e3b`, with network denied at the process; no key, no model.

| # | Check | Commands | Output (trimmed) | Pass/Fail |
| --- | --- | --- | --- | --- |
| 6 | Deterministic, offline | `pnpm eval` twice; `cmp` with the committed file | Byte-identical; no network call, no key read. | Pass |
| 4 | Independent recount | Seven numbers recomputed in a scratch script (settled and escalated counts, 44/16, questions, verdict totals, not-returned items) | All agree. | Pass |
| 6 | Drift caught | One engine verdict flipped in a scratch copy; the committed-file test | Fails, naming the new `gen-001` violation. | Pass |
| 7 | Bad input | A malformed expected file | A shape error names the file; a JSON syntax error didn't. | Fail (fixed in `f8284b6`) |
| 5 | Newcomer reading | Read `evals/results.md` | "Failures (0)" could read as zero over all 300; "keyed perfectly by a person" implied a human baseline; "never edited by hand" claimed more than the test shows. | Fail (fixed in `b0043fd`, `af60e5b`, `d7c80f0`) |
| - | Full check and parity | `pnpm check`; `cmp` against `main` | 620 tests; demo stdout byte-identical. | Pass |

After the fixes, at `d7c80f0`: `pnpm check` exits 0 (624 tests); headline numbers unchanged.

## Code review

**PR A**, reviewed at `659fa32` with a scratch mutation sweep over all 300 cases: request changes. Plan flips, counted conflict lines, credited unsupported lines, escalations and the abstention split hold; +601 lines accepted unsplit.

- A-F1 (critical): a duplicate pair's severity was judged per line, so both lines rejected (30 cases) or both counted beside an uncounted dose (7 cases) read as not critical. Fixed in `f961416` (each pair judged once per antigen). Coordinator decision: `does_not_count` with `needs_review` on a pair is wrong, not critical.
- A-F2: `extraneous` wasn't treated as confident. Fixed in `086309c` (confident means not `needs_review`).
- A-F3: a confident verdict with no expected item (a lead, an antigen the product lacks) was only "unexpected". Fixed in `239ad80` (critical too).

None changes today's headline of 0.

**PR B**, reviewed at `8808202`: approve with changes. Both pinned histories agree with the rules, and changing each of the 1,627 clean verdicts on its own produced a critical error every time, so the clean score is credible.

- B-F1: a verdict holding both `status` and `accepted` passed validation and let a wrong status hide a critical error. Fixed in `baa27e9` (strict shapes; the parsed projection returned).
- B-F2: model calls were a constant 0. Fixed in `b12fe1f` (a test makes any model construction throw, replay included, and runs both rows).
- B-F3: the verdict totals lacked context. Fixed in `9e759c7` (14 templates; pairs one item per antigen; unsupported entries credited without antigen verdicts).
