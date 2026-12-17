# 003. Engine in CDSi vocabulary, and nurse answers rerun

- **Issue:** #4 · **Critical:** yes · **Invariants:** 1, 2, 3, 6, 9 · **ADRs:** 0002, 0003, 0005, 0006, 0011
- **Approved:** coordinator, delegated by project owner, 2026-12-17. Decisions: 1 P5 proposed baseline, 2 R3 v2 approved interpretation, 3 synthetic child.json, 4 seven PRs re-cut by vaccine, 5 no MMRV before 15 months plus an R1 flag.

## Decisions (settled)

Policy applied: foreign precedent alone makes an item **proposed**; a reading of the NCIS makes it **approved**, with a simulated medical-lead approval.

1. **Interval baseline: P5, proposed.** CDSi measures an interval from the previous dose, counted or not (Logic Specification v4.6, CALCDTINT-1), which is foreign precedent. It becomes P5, with F rows quoting CALCDTINT-1 and the glossary's "Previous Vaccine Dose Administered" verbatim, and a `rule:P5` dimension. In force, the baseline is the previous dose; out of force, it is the last dose that counted. When the two agree, nothing is asked; when they disagree, the dose is `needs_review` naming P5. Same-day entries follow: an entry on the same date is a previous dose (CDSi glossary), so a same-day MMR duplicate is 0 days from its baseline under both readings and settles `does_not_count`, with its reason naming the other line. A same-day varicella duplicate under 13 is `needs_review` while P4 is proposed (decision 2).
2. **R3 v2: approved interpretation.** A past varicella dose 2 under 13 given 3 calendar months or more after dose 1 counts. This reads Q6's "3 months apart" in the same way as R4's "a longer gap is still valid", so R3 v2 is `approved` (simulated) with `appliesTo: 'both'`, an `interpretation` field and a new basis. A gap under 3 months has no approved rule: its outcome in a world with P4 out of force is `undecided`, so the dose is `needs_review` while P4 is proposed.
3. **Synthetic `child.json`.** Each case has `{ dob, visit }`. It is read by code only, never sent to the model, and the visit is invariant 9's as-of date. `hard-01` has `dob: 2023-06-15` and `visit: 2025-05-20`, so the child is 19 months old at dose 1. `data/expected/hard-01.json` is synthetic and authored with the fixture, so it is updated in the PR that changes the output. A missing or malformed `child.json`, a date that isn't a real calendar date from 1900-01-01 to 2099-12-31, or `dob` after `visit`, is an error with a non-zero exit. A reading before `dob` or after `visit` escalates the case (`outside_child_dates`) with its line. A visit at 18 or older escalates as `outside_ncis_ages`.
4. **Seven PRs, re-cut by vaccine.** **No commit makes a dose judged before every approved and proposed rule that can touch its verdict is wired.** Proposed rules land with the approved rules they qualify. Each PR stays under about 400 changed lines, excluding fixtures.
5. **Planned dose 2.** MMRV is not offered for dose 2 before 15 months: R5 v2 cites Q8 ("dose 2 at any age (i.e. 15 months to 12 years)"). A planned date earlier than R1's 15 months carries a visible flag naming R1. The medical lead may confirm this later (QUESTIONS.md).

## Outcome and checks

The engine judges every MMR and varicella dose per antigen, under every approved rule, in every world. Proposed items, answers and approvals only pin worlds, and the assessment cites a source for every fact.

| # | PR | Acceptance check | `hard-01` vs `main` |
| --- | --- | --- | --- |
| 1 | 1 | **CDSi calendar** (CALCDT-1 to CALCDT-6, F8): 31 Jan + 1 month = 1 Mar; 29 Feb 2024 + 1 year = 1 Mar 2025; years, then months, then days. **Worlds:** dimensions multiply into worlds; above 4,096 the case escalates as `too_many_worlds`; `splitBy` lists only the dimensions that change a verdict on their own. **Child:** the `child.json` errors and escalations in decision 3. `hard-01`'s request, and so its recording key, is unchanged. | byte-identical |
| 2 | 2 | **MMR walk.** R2's and R7's pairs pass, and the trace exposes R2's alternative with `rule:P2` out of force, where R2's pair stays `does_not_count` (an approved move of that assertion, not an edit to the pair). A repeat gap of 24–27 days is `needs_review` (P2). A first dose at 12 months or older `counts`, citing R2 ("2-dose series") with `rule:P3` evaluated and agreeing; under 12 months with no travel input it is `needs_review` naming P3. P5: a third dose 28 days or more after the last counted dose but under 28 days after an invalid one is `needs_review` naming P5. A same-day duplicate settles `does_not_count`; a dose after two that count is `extraneous`. Each world orders its own doses, so `order_ambiguous`, `too_many_ambiguous` and `series_unsupported` go. | L3 gains `counts`; verdicts gain `because` |
| 3 | 2 | **Why-trace.** Every verdict carries `because`: the rule `{ id, version }` and its inputs (line ids, pinned readings, alias→product→antigen links). A verdict without one fails `tsc`. `fact-requires-source.test.ts` resolves every reference in `hard-01`, in an escalation and in the property assessments. Escalations after verification carry the verified entries. | — |
| 4 | 2 | **Invariant 3 property** (fast-check), written before the cross-world comparison: a settled verdict holds with any dimension pinned to any reading; `needs_review` has a non-empty `splitBy`, a settled verdict has none, and with every dimension pinned nothing is split. Generator: gaps within 5 days of each threshold, ages within 5 days of 6 and 12 months and 13 years, 0–3 ambiguous dates, same-day entries, 3 or more doses, the travel input. | — |
| 5 | 3 | **Varicella and cross-vaccine.** VARIVAX entries are read. R4's pair passes, and the R4 band uses the age on the dose date. R3 v2: 27 days, 28 days, 3 months and a same-day duplicate under 13. P4's pair is `needs_review`. P2 v2 also covers R4, so 24–27 days at 13–17 is `needs_review`. P1's pair is `needs_review`. SPEC.md's R3 row and `'R3 approved both'` in `rules.test.ts` change with R3 v2. | unchanged |
| 6 | 3 | **Products.** A pointed line with an unmapped product is `unsupported` (`unknown-product v1`); a proposed-alias line is `unsupported` and names `alias:MMR-II v1` as awaiting approval. `product:LINE`'s readings are the antigen sets of the table's products plus "none" (three today). Three unmapped lines and one ambiguous date are assessed, not `too_many_worlds`. | unchanged |
| 7 | 4 | **Approvals** (ADR 0011). `pnpm cli assess <case> --approvals <file>` checks each record `{ item, role, basis, date, simulated: true }` at the boundary. It rejects a wrong version, an approved or unknown item, another role, a blank basis, a bad date, a missing marker, or a second record for the same item, with a non-zero exit. A valid record pins `rule:P*` in force, or a proposed alias's entries to its product. In a history with `MMR-II`, `M-M-R II` and unmapped lines, approving `alias:MMR-II` changes only the verdicts that depend on `MMR-II` entries, the unmapped line stays `unsupported`, and approving P2 pins no product dimension (and vice versa). The trace names the approvals used. | unchanged |
| 8 | 4 | **Invariant 6 and 9 properties.** A settled verdict holds under every subset of approvals and when a proposed rule's parameter changes. Shuffled approvals and pointers give byte-identical JSON. Each property's red is a recorded mutation with its counterexample. | — |
| 9 | 5 | **Answers rerun code only.** `decide(evidence, child, inputs)` is pure: one test calls it on in-memory evidence, with answers and approvals and no case directory, and a lint rule stops `src/decide/` importing `src/agent/`. `--answer S1-L4=2025-04-03` gives L4 `counts` for measles, mumps and rubella. `--answer S1-L4=2025-03-04` gives `does_not_count`. `--answer "S1-L4=I don't know"` stays `needs_review` with the same question. An answer naming no entry or no reading of it is an error with a non-zero exit. `--travel S1-Ln` (nurse-confirmed) brings R7 in. The invariant 9 property also shuffles answers. | unchanged without answers |
| 10 | 5 | **Question.** `conflicting-date v1` asks about the date dimension in the most `splitBy` lists (ties go to line order). A split caused only by proposed items asks nothing and names the items awaiting approval. | gains the question |
| 11 | 6 | **Plan.** The R1, R3, R5 v2 and R6 pairs pass through `plan`. The next dose per antigen uses R1 for dose 1, and R2, R3 or R4 for later doses, from the baseline in each world. MMRV is offered for dose 2 only from 15 months to 12 years (R5 v2) and for dose 1 with R6's consent flag; a date before 15 months is flagged with R1. Each world gets a plan: if dose counts agree, the latest earliest date is shown (`hard-01` answered "4 March": a repeat from 2025-04-01); if they differ, or an `unsupported` entry could change it, the plan is `needs_review`. Every plan date and flag cites its rule, its baseline line and any dimension that moved it. A measles dose at 9 months followed by two MMR doses has a settled, complete plan and no question. | gains a plan |
| 12 | 7 | **CDSi conformance.** 14 cases (table below) each give CDC's result or the labelled Singapore deviation, and each deviation names its rule or decision. | unchanged |
| 13 | all | `pnpm check` passes on every commit. The Verification section shows `pnpm cli assess hard-01` against `main`, matching the last column. | |

## Plan

- **Approach:** `assess` builds dimensions (date readings, `rule:P1`–`P5`, `product:LINE`) and multiplies them into worlds. In each world it walks every antigen's doses in date order under the approved rules, using ADR 0003's vocabulary: minimum age and interval, per-rule grace via P2's `graceFor`, live-virus conflict as P1, and `extraneous`. It then compares verdicts across worlds per `(line, antigen)`. Outcomes in a world are `counts`, `does_not_count`, `extraneous` or `undecided`; SPEC.md invariant 1 gains `extraneous` (ADR 0003). Answers and approvals remove readings before enumeration. `run.ts` splits into `investigate` (model) and the pure `decide`.
- **Knowledge changes:** P5 v1 (proposed, F6, F7). R3 v2 (approved interpretation). P2 v2 (`graceFor: ['R2', 'R4']`). R5 v2 (adds Q8). Each is a new version with a new basis, and the rule examples gain P5's pair. Extract row F8 quotes CALCDT-2, CALCDT-5 and CALCDT-6, the month-end convention adopted on 2026-12-17.
- **Reuse:** `Date.UTC` for CDSi dates (no date library, already decided); literal types for dimension ids; fast-check for properties; ESLint `no-restricted-imports` for the import boundary. Hand-written: the world product and `splitBy`, about 30 lines, because no library enumerates labelled dimensions.
- **New dependencies:** fast-check, approved in QUESTIONS.md, added in PR 2.
- **CDSi source:** *CDSi Test Cases – Healthy Childhood and Adult* v4.47, updated October 2026, at https://www.cdc.gov/iis/downloads/cdsi-healthy-childhood-and-adult-test-cases-v4.47.xlsx, SHA-256 `04aee59fb16b9edd465208beee6448c2cbe71859de55f7561a77eeece4b50f9a`, read on 2026-12-17. The F rows quote *Logic Specification for ACIP Recommendations* v4.6 (13 Dec 2024), https://www.cdc.gov/iis/downloads/logic-spec-acip-rec-4.6.pdf: CALCDTINT-1 on p29, CALCDT on p27, the glossary on p114. **Terms:** the CDSi page states none. CDC's [Use of Agency Materials](https://www.cdc.gov/other/agencymaterials.html) says its material is mostly public domain and "may be freely used or reproduced without obtaining copyright permission", asking for attribution, no implied endorsement and no change to substantive content. So the fixture keeps CDC's values verbatim, with our expectation in a separate field, plus attribution and a no-endorsement line (row C1).

  | CDC id | Case | CDC | Singapore | Deviation |
  | --- | --- | --- | --- | --- |
  | 2013-0540 | MMR 1 at 12 months − 5 days | Not Valid | `needs_review` | P3 proposed |
  | 2013-0541 | MMR 1 at 12 months − 4 days | Valid | `needs_review` | P3 proposed; P2 has no grace on age |
  | 2013-0542 | MMR 1 at 12 months | Valid; dose 2 from 2026-11-09 | `counts`; from 2026-11-06, flagged R1 | NCIS has no 13-month dose 2 age |
  | 2013-0544 | MMR 1→2 at 28 days | Valid | `counts` | none |
  | 2013-0573 | MMR 1→2 at 23 days | Not Valid; repeat from 2026-11-06 | `does_not_count`; same date | none |
  | 2013-0574 | MMR 1→2 at 24 days | Valid | `needs_review` | P2 proposed |
  | 2013-0545 | MMR and VAR on the same day at 12 months | both Valid | both `counts` | none |
  | 2013-0546 | MMR and VAR at 12 and 13 months | all Valid | MMR `counts`; VAR 2 `needs_review` | P4 proposed |
  | 2013-0547 | VAR → MMR at 27 days | MMR Not Valid | `needs_review` | P1 proposed |
  | 2013-0548 | VAR → MMR at 28 days | Valid | `counts` | none |
  | 2013-0808 | VAR 1→2 at 27 days, under 13 | Not Valid | `needs_review` | P4 proposed |
  | 2013-0809 | VAR 1→2 at 28 days, under 13 | Valid | `needs_review` | P4 proposed |
  | 2013-0810 | VAR 1→2 at 23 days, 13 or older | Not Valid | `does_not_count` | none (R4) |
  | 2013-0811 | VAR 1→2 at 24 days, 13 or older | Valid | `needs_review` | P2 v2 proposed |

  The workbook has no MMR or varicella case with the table's products that evaluates a third dose after an invalid one, or an extra dose (its only `Extraneous` dose is single-antigen mumps). Check 2 covers both with our own tests.
- **Out of scope:** MMRV and LAIV products (none is in the table, so `Priorix-Tetra` is `unsupported`, and a past MMRV dose at 13 or older stays open); the date of birth parsed from text; duplicate proposals across sources (S5b); the UI (S4); the other CDSi cases; ICE or Cicada as oracles.

## Tasks

Test-first, with one commit at green per task; every commit passes `pnpm check`. Tasks run in order within a PR. A rewritten test states which assertion replaces the old one.

| # | PR | Task (files) | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- |
| 1 | 1 | CDSi calendar; F8 row (`src/decide/calendar.ts`, `test/decide/calendar.test.ts`, `docs/ncis-extract.md`) | `Error: Cannot find module '../../src/decide/calendar.ts'` (all eight CALCDT cases) | [x] |
| 2 | 1 | Worlds, cap and `splitBy`; S1's `assess` uses them, with byte-identical output (`src/decide/worlds.ts`, `src/decide/assess.ts`, `src/types.ts`, `test/decide/worlds.test.ts`, `test/decide/assess.test.ts`) | `Error: Cannot find module '../../src/decide/worlds.ts'`; thirteen ambiguous dates gave `expected { kind: 'escalated', …(2) } to deeply equal { kind: 'escalated', …(2) }` (`too_many_ambiguous`, not `too_many_worlds`) | [x] |
| 3 | 1 | `child.json` boundary and escalations; `hard-01`'s child (`src/data/child.ts`, `src/run.ts`, `src/decide/assess.ts`, `src/types.ts`, `data/cases/hard-01/child.json`, `test/data/child.test.ts`, `test/decide/assess.test.ts`; `test/invariants/ambiguity-escalates.test.ts` and `test/knowledge/rules.test.ts` pass a child, assertions unchanged) | `Error: Cannot find module '../../src/data/child.ts'`; a reading before the birth and a visit on the 18th birthday each gave `expected { kind: 'assessed', …(3) } to deeply equal { kind: 'escalated', …(2) }`. The request is unchanged: `hard-01` still replays its recording. | [x] |
| 4 | 2 | Trace type `because`, before the walk (`src/types.ts`, `test/knowledge/types.check.ts`, `src/decide/assess.ts`, `test/hard-01.test.ts`, `test/decide/assess.test.ts`, `test/invariants/ambiguity-escalates.test.ts`) | `tsc`: `'because' does not exist in type` on the traced fixture (the untraced one compiled). S1's verdicts take the new shape: `previous`, `rule` and `readings` give way to `because` and `alternatives`, and the four tests that asserted the old shape assert the trace instead. | [x] |
| 5 | 2 | fast-check; the invariant 3 property, red against S1's single-pair engine (`package.json`, `test/invariants/ambiguity-escalates.property.test.ts`) | Written before the walk; against S1's engine: `Counterexample: [{"entries":[…"readings":["2020-07-15"]},{…"readings":["2020-07-15"]}],"travel":[]}]` `expected 'escalated' to be 'assessed'` (a same-day pair). Committed after task 6, so that every commit passes `pnpm check`. fast-check 4.10.1: the 5.x releases are under two weeks old. Rule dimensions can't be pinned until approvals land (PR 4), so "every dimension pinned" pins every date. | [x] |
| 6 | 2 | MMR walk with R2+P2, P3+R7, P5, same day and `extraneous`; P5 and F6–F7; rewrite `hard-01.test.ts`, `ambiguity-escalates.test.ts` and the R2 pair test; update `data/expected/hard-01.json` (`src/decide/assess.ts`, `src/knowledge/rules.ts`, tests, `docs/ncis-extract.md`, `docs/SPEC.md`, `test/knowledge/rule-examples.ts`, `data/expected/hard-01.json`) | Against S1's engine, 14 tests failed, among them: `hard-01` `expected [ { line: 'S1-L4', …(5) }, …(2) ] to deeply equal [ { line: 'S1-L3', …(3) }, …(5) ]` (no dose 1 verdict); 23 days `expected [ 'does_not_count', …(2) ] to deeply equal [ 'counts', …(5) ]`; P5 `expected undefined to match object { status: 'needs_review', …(2) }`; extraneous `expected { kind: 'escalated', …(2) }`; `R7: no verdict for the last dose`; P2's pair `expected 'does_not_count' to be 'counts'`. Replaced S1 tests: three escalations (`series_unsupported` twice, `order_ambiguous`) now assert the per-world verdicts; `too_many_ambiguous` now asserts two ambiguous dates judged together; R2's pair test runs every MMR pair and reads R2's alternative with P2 out of force. | [x] |
| 7 | 2 | Resolver test; escalations carry entries (`test/invariants/fact-requires-source.test.ts`, `src/decide/assess.ts`) | | [ ] |
| 8 | 3 | VARIVAX readable with R4, R3 v2, P4, P2 v2 and P1; SPEC.md R3 row; `rules.test.ts` (`src/decide/verify.ts`, `src/decide/assess.ts`, `src/knowledge/rules.ts`, tests) | | [ ] |
| 9 | 3 | `unsupported` entries and `product:LINE` (`src/decide/verify.ts`, `src/decide/assess.ts`, `src/types.ts`, tests) | | [ ] |
| 10 | 4 | Approval boundary, `--approvals`, pinning, siblings (`src/decide/approvals.ts`, `src/cli.ts`, `src/run.ts`, tests) | | [ ] |
| 11 | 4 | Invariant 6 and 9 properties, with mutation reds (`test/invariants/*.property.test.ts`) | | [ ] |
| 12 | 5 | `hard-01` answers end to end as the red; `decide` split, import lint rule, answers and travel at the boundary (`src/run.ts`, `src/cli.ts`, `src/decide/inputs.ts`, `eslint.config.js`, `test/hard-01.test.ts`) | | [ ] |
| 13 | 5 | Question selection (`src/decide/question.ts`, test) | | [ ] |
| 14 | 6 | Plan with R1, R3, R5 v2 and R6, the R1 flag, the per-world earliest date and the 9-month pattern (`src/decide/plan.ts`, `src/knowledge/rules.ts`, tests) | | [ ] |
| 15 | 7 | Row C1; CDSi fixture and conformance test (`docs/ncis-extract.md`, `test/cdsi/cases.ts`, `test/cdsi/conformance.test.ts`) | | [ ] |
| F1 | 1 | Review fix 1: one calendar unit per call, normalising after each; mixed periods removed (`src/decide/calendar.ts`, `src/decide/assess.ts`, `test/decide/calendar.test.ts`) | `AssertionError: expected '2000-01-01' to be '2003-01-01'` and seven more (the old signature ignored a positional amount) | [x] |
| F2 | 1 | Review fix 2: literal years in the calendar; child dates from 1900-01-01 to 2099-12-31 (`src/decide/calendar.ts`, `src/data/child.ts`, tests) | `expected '1999-01-01' to be '0099-01-01'`; `promise resolved "{ dob: '1899-12-31', …(1) }" instead of rejecting`, and the same for a 2100 visit | [x] |
| F3 | 1 | Verification fix: impossible dates give the `child.json` diagnostic (`src/data/child.ts`, `test/data/child.test.ts`) | `expected [Function] to throw error matching /child\.json/ but got 'Invalid time value'` for `2023-13-01` and `2023-06-00` | [x] |

Estimated sizes, excluding fixtures: PR 1 about 200 lines, PR 2 about 400, PR 3 about 350, PR 4 about 250, PR 5 about 300, PR 6 about 350, PR 7 about 80. Each PR records its own Verification rows.

## Spec review

Review F (one reviewer, critical issue), verdict "approve with changes". All 12 required changes are applied.

- 1 (critical), proposed rules arriving after the approved ones: re-cut into seven PRs by vaccine, with the "no dose judged before its rules" rule and a `hard-01` column per check (decision 4).
- 2 (critical), no rule for a first dose: check 2 states dose 1's verdict and `because`, citing R2 with P3 evaluated; QUESTIONS.md records "counts unless a rule objects".
- 3 (critical), product dimension flooding the cap: readings bounded to the table's antigen sets plus none, with the three-unmapped-lines test (check 6).
- 4, MMRV and dose 2 before 15 months: decision 5, R5 v2 citing Q8 and an R1 flag (check 11).
- 5, R2's pair once P2 is wired: asserted on the `rule:P2` out-of-force alternative, wired in the same PR (check 2).
- 6, baseline only in code: it is now P5 with verbatim F6–F7, and F8 covers the calendar (decision 1).
- 7, decision 2 loose ends: same-day varicella, the SPEC.md row and `rules.test.ts` edits, and an `undecided` outcome (decision 2, check 5).
- 8, `child.json` gaps: age corrected to 19 months, range and error rules, and an unchanged request (decision 3, check 1).
- 9, vacuous properties: generator domain stated, two-way invariant 3, invariant 6 parameter and rejection cases, answers shuffled once they exist, mutation reds (checks 4, 8, 9). The "rejected approval equals none" property is dropped: a rejection is now a boundary error, so no assessment is produced.
- 10, ADR 0011 gaps: duplicate rejection, the sibling history, the named alias, in-memory `decide`, escalations with entries, plan trace and `--approvals` (checks 3, 6, 7, 9, 11).
- 11, task order and files: the trace type comes before the walk, rewritten tests are listed, tasks are serial within each PR, and the answers test is task 12's red.
- 12, CDSi coverage: 2013-0545 and 2013-0546 are added, the full hash is given, and the 9-month pattern is in check 11. The workbook has no table-product case for a third dose after an invalid one or for an extra dose, so our own tests cover them.

## Verification

**PR 1**, run at `76b9136` by an independent verifier against `main` at `126f12b`, with case mutations in a temporary directory (`$cases`) and an export of `main` (`$baseline`). Rows and defects marked **fixed** failed there and were fixed afterwards.

| # | Check | Commands | Output (trimmed) | Pass/Fail |
| --- | --- | --- | --- | --- |
| 1 | Frozen install and full check | `pnpm install --frozen-lockfile`, then `pnpm check` | Both exited 0. Typecheck, lint and format passed. 18 test files, 84 tests passed. | Pass |
| 2 | Calendar month end, leap day and day adjustment | Called `addPeriod` from `src/decide/calendar.ts` with the three date and period pairs shown. | `2000-01-31 + 1 month = 2000-03-01`; `2024-02-29 + 1 year = 2025-03-01`; `2000-01-31 + 6 months − 4 days = 2000-07-27`. PR 1's CLI uses the calendar only for the 18-year boundary, so the month and day operations were exercised directly. | Pass |
| 3 | World multiplication and 4,096 cap | `pnpm --silent cli assess worlds-12 --cases "$cases"` and the same command for `worlds-13`; called `worldsOf` directly for the boundary count. Each entry had two valid readings and a replay pointer. | 12 binary dimensions produced exactly 4,096 worlds and reached `too_many_ambiguous`, the inherited assessment limit. 13 binary dimensions produced `too_many_worlds` with all 13 line IDs. Both exits 0. | Pass |
| 4 | `splitBy` identifies verdict-changing dimensions | `pnpm --silent cli assess hard-01`; called `splitBy` on four worlds from two binary dimensions with the outcome depending on the second dimension alone. | CLI reports `["date:S1-L4"]` for all three antigen verdicts. The March reading gives 21 days and `does_not_count`, April gives 51 days and `counts`. The two-dimension probe returned only `date:S1-L2`. The inherited assessment limit prevents that second probe through the CLI. | Pass |
| 5 | Missing, malformed and reversed `child.json` | Ran `pnpm --silent cli assess <case> --cases "$cases"` for `missing`, `malformed`, and `reversed`. | Exit 1 for each. `ENOENT`, `child.json is not JSON`, and `child.json has a dob after the visit`, respectively. | Pass |
| 6 | Readings outside the child dates | Same command for `before` with DOB `2025-02-12` and `after` with visit `2025-03-20`. | Exit 0 and `outside_child_dates` for both. The first names `S1-L3`. The second names `S1-L4`, whose April reading is after the visit while its March reading is within range. | Pass |
| 7 | Outside NCIS ages | Same command for `age18`, with DOB `2007-05-20` and visit `2025-05-20`. | Exit 0 and `outside_ncis_ages` on the 18th birthday. | Pass |
| 8 | Unchanged hard case and recording key | `pnpm --silent cli assess hard-01 > feature.json`; `pnpm --dir "$baseline" --silent cli assess hard-01 > main.json`; `cmp main.json feature.json`; compared the request implementation, booklet and recording files. | Both CLI runs replayed successfully. The request implementation, booklet and recording had no diff. `cmp` exited 0 with no output. Both outputs were 2,303 bytes. | Pass |
| 9 | Verify the F8 quotations in the source | Opened the linked PDF at page 27 and captured Table 3-6. | CALCDT-2, CALCDT-5 and CALCDT-6 match the wording in F8. | Pass |
| 10 | Recorded reds and test landing order | `git log --reverse --name-status main..HEAD`; `git show <commit>:docs/specs/003-engine.md`; reran `pnpm check` from each task snapshot. | `0055ac1` records the missing calendar module and lands its test with the code (71 tests passed). `e996e7d` records the missing worlds module and the old cap reason, with both tests in the implementation commit (75 passed). `76b9136` records the missing child module and the absent child-date and age escalations, with tests in the implementation commit (84 passed). | Pass |
| 11 | 18-year boundary for an accepted four-digit year below 0100 | Same CLI command for `early-year` with DOB `0081-01-01` and visit `0099-01-01`; called `addPeriod('0081-01-01', { years: 18 })`. | The helper returned `1999-01-01`, and the CLI reported `outside_child_dates`. The visit is exactly 18 years after birth and should give `outside_ncis_ages`. | Fail → **fixed** (F2): the calendar keeps years literal (`0081-01-01` + 18 years = `0099-01-01`), and `child.json` now accepts dates from 1900-01-01 to 2099-12-31 only, so this input is a boundary error |

Defects:

- Years 0–99 were read as 1900–1999 by the date constructor in `src/decide/calendar.ts`, so the age escalation could be wrong (check 11). **Fixed** in F2, with regressions at both ends of the accepted range.
- An impossible month in valid JSON, such as DOB `2023-13-01`, exited 1 with `RangeError: Invalid time value` instead of the diagnostic naming `child.json` and its fields. **Fixed** in F3: it now gives that diagnostic, still with exit 1.
- Coverage note (mixed year and month periods normalising once): **fixed** in F1 by removing mixed periods.

After the fixes, at `59c262c`: `pnpm check` exits 0 (18 files, 91 tests), and `pnpm cli assess hard-01` is byte-identical to `main` (`cmp` exit 0; 2,303 bytes, SHA-256 `b736bba2…`).

## Code review

**PR 1**, reviewing `main...76b9136`. Verdict: **REQUEST CHANGES → fixed.** There were two important findings and no critical ones; both were fixed in this PR.

- 1, mixed periods skipped the year step's month-end correction (`2024-02-29` + 1 year + 1 month gave `2025-03-29`): table 3-6 doesn't settle when a mixed period normalises, and no planned caller needs one, so the calendar takes one unit per call and normalises after each; callers chain calls in CALCDT-6's order. The regression gives `2025-04-01` (F1).
- 2, accepted years could bypass or invert the age cutoff (`0001-01-01` to `0100-01-01`, and `9982-01-01`): the calendar sets years with `setUTCFullYear`, so they stay literal, and `child.json` accepts dates from 1900-01-01 to 2099-12-31 only, which keeps years four-digit and ISO comparisons exact; regressions cover both ends of the range (F2).

Accepted choices: worlds wired into S1's engine; `too_many_ambiguous` kept until PR 2's per-world ordering; rejected approvals as boundary errors (asserted in PR 4); the parse catch that adds the path and expected shape.
