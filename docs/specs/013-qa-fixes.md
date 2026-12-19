# 013. QA fixes (P1 and P2)

- **Issue:** (to be filed) · **Critical:** yes (response boundary: the generated-case route and the child dates in the payload; no rule, engine or masking change) · **Invariants:** 2, 3, 4, 6, 8 and 9 kept · **ADRs:** 0006, 0010
- **Approved:** coordinator, delegated by project owner, 2026-12-19. Decisions: item 4 by code and labelled (decision 1); the response boundary as decision 2; item 16 server-supplied with age deferred; and the review decisions as recorded.

Three testers drove the real app and reported 30 issues (a merged list; the 17 P1 and P2 items are here, P3 stays open). Plain CSS, native elements, no new dependency, no router: a link is a URL with query parameters, as `?view=ops` and `?case=` already are.

## Decisions for the human

1. **Item 4: how a generated case is assessed on the case screen.** By code, as the operations view reads it (`assessByCode`, masked case files only, no recording): the case screen names this baseline and says it excludes the simulated approvals made on the operations page, beside the assessment. Opened from a changed row, it shows the baseline, and the operations view labels its result as the simulation. The demo cases keep their replay path. **Recommend.** The alternative, replaying recordings, can disagree with the ops count.
2. **Response boundary (critical).** The generated-case route resolves ids only from the two fixed case roots (`data/cases`, `data/generated`) by the existing directory allowlist; static serving stays confined to the web directory; the two dates come from validated `readChild`; the existing masked response and withheld-evidence path are reused; errors stay fixed.
3. **Item 3: say it beside the date, no engine change.** `plan.ts` takes the later of the worlds' earliest dates, so P5 moves the date (hard-01: 11 Mar without P5, 1 Apr with it) though the dose's verdict is unchanged. The row reads: "1 Apr is the earliest date that works under both readings of proposed rule P5. P5 is awaiting approval." from the cited rule's own status and the row's approval references.
4. **Item 14: engine or screen? Screen only.** `offer` in `src/decide/plan.ts` attaches R6 on purpose when MMRV would also give another row's dose 1. The screen uses the existing R6 flag as the trigger and the plan's dose 1 rows to name what the combined vaccine would give ("also varicella dose 1"), keeping R6's advice and consent text and rule reference. It does `hard-01` and `lead-01`, and a row without the flag shows nothing. No age, date or eligibility logic in the screen. The `offer` comment wording is left for the reviewer.
5. **Item 16: the server says it.** The payload carries the validated visit date and, for each due row, its relation to the visit as a label the screen renders verbatim ("Due before the visit date", "Due on the visit date", "Due after the visit date"). Nothing in the screen compares dates. Age at visit is deferred: the calendar code only adds periods, so an age would be new date arithmetic.

## Outcome and checks

A nurse can change or undo an answer, sees what each answer does, and is told what to do when unsure. Anyone can move between the case list, a case and the operations view, and read both screens on a phone.

| # | PR | Acceptance check (what a person sees or does) |
| --- | --- | --- |
| 1 | A | On `hard-01`, after Confirm on 4 Mar, the question stays with 4 Mar chosen. Choosing 3 Apr and confirming changes the verdict. "Undo answer" returns the case to "Needs review" with no reload. Confirm and Undo act on their own card's line, one request at a time; a refused request keeps the last successful answer and assessment. Same for 3 Apr and "I don't know". |
| 2 | A | Next to the question, each answer lists its outcome and interval; on `hard-01` both the 21-day and 51-day outcomes show. The explanation shown when each answer was made is kept after answering, for either answer. If a later question remains, the latest payload's question is shown (a case with two successive questions: answering the first shows the second and keeps the first's explanation). |
| 3 | A | After 4 Mar, the measles, mumps and rubella plan rows say beside the date: "1 Apr is the earliest date that works under both readings of proposed rule P5. P5 is awaiting approval." with the rule's status and source; an approved-only plan (`routine-01`) shows no such line. |
| 4 | B | On the operations view every case id is a link. Opening a changed row's case (e.g. `gen-037`) shows its case screen with the baseline assessment, beside it "Read by code, no model. Excludes the simulated approvals made on the operations page", and links back to the operations view and the case list; the operations view labels its after-result as the simulation. Unknown ids show the same links. A generated case's response holds no unmasked name or id (a normal case and one with surviving identity fragments, which withholds evidence); it reads case files only and needs no recording; ids outside the two case roots, and any path outside the web directory, give the fixed errors. |
| 5 | A | After "I don't know" the screen says: "Next step: ask a senior nurse to check the booklet. This case stays held for review until a date is confirmed." |
| 6 | C | `pnpm cli assess gen-037 --cases data/generated` with the default settings prints one line naming the case and label and the recovery command, exit 1, no stack trace. Running the printed command prints the assessment as JSON. A bare `pnpm cli assess gen-037` is the ordinary unknown-case error (check 7). |
| 7 | C | Unknown case, missing `--approvals` file, `--answer S1-L9=2025-01-01` (names no entry), unknown option and unknown model label each print one plain line and exit 1 with no stack trace. `--answer S1-L4=31/02/2025` says the expected format is YYYY-MM-DD; `--answer S1-L4=2025-02-31` names the calendar error (not a real date). |
| 8 | B | At 390 px the case screen shows Evidence, Steps and Assessment stacked, with no sideways page scroll, at a readable size; the operations view too. Both pages carry the viewport meta tag. |
| 9 | B | The basis field says "500 characters" beside it and cannot be typed past 500. The server refuses 501 with a fixed, specific 400 and accepts 500 (native length counting). Long text with no spaces wraps at the limit and the page does not widen. A whole request over the byte cap is a 413 with its own message. |
| 10 | A, B | With the server stopped, Confirm says "The answer was not saved. The server could not be reached; try again." and Approve says "Nothing changed. The server could not be reached; try again." A refused approval (400) names the basis and role, or the 500 limit; a 413 says the request was too large. Neither says "run log". |
| 11 | B | The operations view opens with the server's total: "N cases wait for a person: needs review X, escalated Y; start with escalated". It says reasons can add up to more than the cases held (a possible duplicate can hold a case independently of rules). "Escalated": no assessment was made; a person reads the booklet. "Settled": no outstanding review in this assessment; the nurse still checks the record. |
| 12 | B | The first Tab on the operations view, before the shared navigation, reaches "Skip to approvals"; Enter focuses the approvals section, also when no mapping is awaiting approval. The main sections are landmarks, each with a heading. |
| 13 | A | On `lead-01` a note beside the plan says the parent recalls a dose (S2-L1) that the plan ignores, and to ask the family for that clinic's record. Cases with no recollection show no note. |
| 14 | A | On `hard-01` after 4 Mar and on `lead-01`, the R6 flag on the dose 2 rows keeps R6's advice and consent text and rule reference, and adds "if MMRV is chosen, it also gives varicella dose 1", naming the dose 1 row. A row without the flag shows no such text. |
| 15 | A | Opening a trace shows words: "Priorix is read as measles, mumps, rubella"; each rule with its one-line approved basis, and a proposed rule with its own status and source note; "Child's date of birth: 15 Jun 2023" and "Visit date: 20 May 2025" with values; citations kept; no `alias:` ids. |
| 16 | A | The header shows the visit date and date of birth from the payload. Each due row carries the server's label: an earlier date reads "Due before the visit date", an equal date "Due on the visit date", a later date "Due after the visit date". Age at visit is not shown (deferred, decision 5). |
| 17 | C | The README's "Run it" section gives `pnpm eval` (writes `evals/results.md`) and `pnpm cli assess` and `quality`, saying they print JSON for tools and name the options from check 6. |

## Plan

- **Approach:** each PR is a screen-by-screen edit with its own tests. The case screen keeps the first (unanswered) payload so the question, its readings and their outcomes stay on screen after an answer; Undo reruns with that line's answer removed. New words are built from payload fields (rules' approved basis, alternatives, plan rows, `child`), each with its `data-path`, so a displayed fact still cites its source.
- **Order and files.** A first, then B rebased on A; C in parallel. No issues are filed (project owner's call).
  - **A** owns the shared contracts: the case request helper and error contract (`web/api.ts`), the case payload (`child`, per-row visit label, in `src/types.ts` and `src/server/api.ts`), the case screen header and wordmark, trace wording, and the case tests and fixtures. Files: `web/screen.tsx`, `question.tsx`, `trace.tsx`, `limits.tsx`, `api.ts`, new `web/case.css`.
  - **B** (after A) owns generated routing (`src/server/api.ts` case roots, `vite.config.ts`, `reader` in the payload), navigation (new `web/nav.tsx` rendered by `main.tsx`; it adds no second wordmark), the skip link placed first in tab order in `main.tsx`, `index.html`, `screen.css`, `ops.tsx`, `format.ts`, and the approval messages and limit in `src/server/ops.ts`. It edits no case-screen file.
  - **C** (parallel) owns `src/cli.ts`, the date message in `src/decide/inputs.ts`, and `README.md`. The replay-miss message is made at the CLI boundary, not in `src/agent`.
- **Reuse:** native `<details>`, `<fieldset>`, `<nav>`, `maxlength`, `@media`, `overflow-wrap`, `Intl` dates already used by `When`. `parseArgs` stays; one top-level error handler in `cli.ts` replaces the traces.
- **New dependencies:** none.
- **Size,** tests included: A about 450 (over the cap, so split before review into A1: items 1, 2, 5, 10's case message and the request contract, about 220; A2: 3, 13 to 16, about 230, after A1); B about 350; C about 150. B's code review goes to a stronger reviewer (response boundary).
- **Out of scope:** a "send to senior nurse" action; a mobile design beyond stacked columns; the P3 items 18 to 30 (including the README's "opens" wording, the home page, the `?` shortcuts and the live region); an engine change; an age in years; filing issues; showing "11 Mar" as the date without P5.

## Tasks

Test-first. The three tables edit different files; no group edits another's.

### PR A: case screen clarity

| # | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- |
| A1 | The question stays after an answer; Undo answer; one request at a time; later questions shown (checks 1, 2, 5) | A | | [ ] |
| A2 | Outcomes beside each answer, kept after answering (check 2) | A | | [ ] |
| A3 | Proposed-rule line on the plan row, from the rule's own status (checks 3, 15) | A | | [ ] |
| A4 | `child` and the per-row visit label in the payload; header and label (checks 15 values, 16) | A | | [ ] |
| A5 | Trace in words (check 15) | A | | [ ] |
| A6 | R6 wording on dose 2 rows (check 14) | A | | [ ] |
| A7 | Lead note beside the plan (check 13) | A | | [ ] |
| A8 | Rerun-failed message (check 10, case side) | A | | [ ] |

### PR B: navigation, layout and errors

| # | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- |
| B1 | The case API serves generated cases by code from the two fixed roots; payload `reader`; response, masking, invariant 8 and no-recording tests (check 4) | B | | [ ] |
| B2 | Nav links on the case, ops and error screens; case ids as links (check 4) | B | | [ ] |
| B3 | Viewport meta, stacked columns, wrapping (checks 8, 9 layout) | B | | [ ] |
| B4 | Basis `maxlength`, limit text, fixed 400 at 501 (check 9) | B | | [ ] |
| B5 | Unreachable versus refused messages on ops and the page errors (check 10) | B | | [ ] |
| B6 | Server waiting total, overlap note, plain words (check 11) | B | | [ ] |
| B7 | Skip link first in tab order, landmarks (check 12) | B | | [ ] |

### PR C: CLI and README

| # | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- |
| C1 | One-line replay-miss error with the recovery command, tested with `--cases data/generated` (check 6) | C | Output was a 17-line stack trace (expected one line, `has no recording … DOSE_DESK_MODEL=small`) | [x] |
| C2 | One-line errors for all bad input; "not a real date" (check 7) | C | Each of the 7 cases printed a 11 to 17 line trace (expected 1 line); `2025-02-31` said "expected YYYY-MM-DD", not "not a real date" | [x] |
| C3 | README commands (check 17) | C | docs test: "expected the Run it section to contain 'pnpm eval'" | [x] |

## Spec review

1. Item 3 understates P5: reworded beside the date from the rule's own status; check 15 keeps citations (decision 3, checks 3, 15).
2. Item 16 compared dates in the screen: the server sends the visit date and a row label, rendered verbatim; age deferred (decision 5, check 16).
3. Item 4 parity: the baseline is named, the exclusion of simulated approvals is stated beside the assessment, ops labels its result as the simulation (decision 1, check 4).
4. Response boundary: fixed roots, confined static serving, validated `readChild`, masked and withheld paths, fixed errors, tests, invariant 8; marked critical (decision 2, check 4). No second spec review, since the fix is adopted in full.
5. Successive questions: the latest payload's question always shows, explanations are kept, Confirm and Undo are per line and serialized (checks 1, 2).
6. Item 14 covers `hard-01` and `lead-01` and a row without the flag, keyed on the R6 flag (decision 4, check 14).
7. Limit and errors: 500 shown and tested at 500 and 501, 413 separate, unreachable versus refused, server total, "can add up", "Settled" reworded, skip link first (checks 9 to 12).
8. CLI: the real reproduction is `--cases data/generated`, recovery command tested, impossible ISO date named (checks 6, 7).
9. PR plan: A owns the shared contracts and case tests, B follows A, C is parallel; issues not filed by decision; line estimates include tests (Plan).

## Verification

## Code review
