# 013. QA fixes (P1 and P2)

- **Issue:** (to be filed) · **Critical:** no (no rule, engine or masking change) · **Invariants:** 2, 3, 4, 6 and 9 kept · **ADRs:** 0006, 0010
- **Approved:** (human, date). Nothing is built until this line is filled in.

Three testers drove the real app and reported 30 issues (a merged list; the 17 P1 and P2 items are here, P3 stays open). Plain CSS, native elements, no new dependency, no router: a link is a URL with query parameters, as `?view=ops` and `?case=` already are.

## Decisions for the human

1. **Item 4: how a generated case is assessed on the case screen.**
   - (a) **By code, as the operations view reads it, labelled "Read by code, no model".** The status matches the number the person clicked, and no recording is needed.
   - (b) Replay the committed small-tier recordings (`data/recordings/small/<case>`), which can disagree with the ops count and need a label.
   - **Recommend (a).** Approvals made on the operations page live only on that page, so the screen says they are not applied here.
2. **Item 14: engine or screen? Screen only.** `offer` in `src/decide/plan.ts` gives R6's flag to every row that offers MMRV when any row of the same plan is a dose 1 at 12 to 47 months. On `hard-01` after 4 Mar, varicella dose 1 is due, so MMRV on the measles dose 2 row would also be varicella's dose 1. That is intended (rule text in `plan.ts`: "carries R6's consent when it gives a dose 1"), but the screen shows the flag with no reason. The screen words it ("if MMRV is chosen, it also gives varicella dose 1") from the plan rows in the payload. The `offer` comment says "each row offering it carries R6's consent when it gives a dose 1", which reads as if only the row's own dose counted. A wording fix in that comment is proposed for the reviewer, not made here.
3. **Item 3: show the proposed rule on the plan row, no engine change.** `settle` takes the first day that counts in every world, so P5 never decides. The row says so in words: "Checked against proposed rule P5, not yet approved: the date counts either way." Recommend; the alternative (leave it in the trace) is the reported defect.
4. **Item 16: what the header shows.** Recommend the visit date and the synthetic date of birth from the payload, each with its `data-path`, and "already passed at the visit" beside an earliest date on or before the visit (an ISO string comparison, no date arithmetic). An age in years needs date arithmetic, which the screen does not do (spec 009): left out.

## Outcome and checks

A nurse can change or undo an answer, sees what each answer does, and is told what to do when unsure. Anyone can move between the case list, a case and the operations view, and read both screens on a phone.

| # | PR | Acceptance check (what a person sees or does) |
| --- | --- | --- |
| 1 | A | On `hard-01`, after Confirm on 4 Mar, the question stays with 4 Mar chosen. Choosing 3 Apr and confirming changes the verdict. "Undo answer" returns the case to "Needs review" with no reload. Same for 3 Apr and "I don't know". |
| 2 | A | Next to the question, each answer lists its outcome and interval ("4 Mar: doesn't count, 21 days after S1-L3"). After answering, the screen still says why ("Your answer 4 Mar: doesn't count, 21 days after S1-L3, rule R2 needs at least 4 weeks"). |
| 3 | A | After 4 Mar, the measles, mumps and rubella plan rows say, beside the date, that a proposed rule (P5) is in its trace, not yet approved, with the sentence from decision 3. An approved-only plan (`routine-01`) shows no such line. |
| 4 | B | On the operations view every case id is a link. Opening `gen-037` shows its case screen, labelled "Read by code, no model", with a link back to the operations view and one to the case list. Unknown ids show the same links. The wordmark links home. |
| 5 | A | After "I don't know" the screen says: "Next step: ask a senior nurse to check the booklet. This case stays held for review until a date is confirmed." |
| 6 | C | `pnpm cli assess gen-037` with the default settings prints one line naming the case and the label, and the options that work, with exit 1 and no stack trace. With the options it names, the assessment prints. |
| 7 | C | Unknown case, missing `--approvals` file, bad `--answer`, unknown option and unknown model label each print one plain line and exit 1 with no stack trace. `--answer S1-L4=2025-02-31` says it is not a real date. |
| 8 | B | At 390 px the case screen shows Evidence, Steps and Assessment stacked, with no sideways page scroll, at a readable size; the operations view too. Both pages carry the viewport meta tag. |
| 9 | B | A 1,000-character basis with no spaces cannot be typed past 500 characters, and a longer one sent directly is refused with 400. Shorter long text wraps, and the page does not widen. |
| 10 | A, B | With the server stopped, Confirm says "The answer was not saved. The server could not be reached; try again." and Approve says "Nothing changed. The server could not be reached; try again." A refused approval (400 or 413) still names the basis and role, and for 413 says the basis is too long. Neither says "run log". |
| 11 | B | The operations view opens with "N cases wait for a person: needs review X, escalated Y; start with escalated". It says a case can have several held reasons, so the reasons add up to more than the cases held. It explains "Escalated" (no assessment was made; a person reads the booklet) and "Settled" (no rule left open; the nurse still checks the record). |
| 12 | B | The first Tab on the operations view reaches "Skip to approvals", and Enter moves focus to that section. The main sections are landmarks, each with a heading. |
| 13 | A | On `lead-01` a note beside the plan says the parent recalls a dose (S2-L1) that the plan ignores, and to ask the family for that clinic's record. Cases with no recollection show no note. |
| 14 | A | On `hard-01` after 4 Mar, the R6 flag on measles, mumps and rubella dose 2 reads as applying "if MMRV is chosen, because it also gives varicella dose 1". On varicella dose 1 it reads as before. |
| 15 | A | Opening a trace shows words: "Priorix is read as measles, mumps, rubella"; each rule with its one-line approved basis; "Child's date of birth: 15 Jun 2023" and "Visit date: 20 May 2025" with values; no `alias:` ids. |
| 16 | A | The header shows the visit date and date of birth. An earliest date on or before the visit reads "14 Jun 2024, already passed at the visit". |
| 17 | C | The README's "Run it" section gives `pnpm eval` (writes `evals/results.md`) and `pnpm cli assess` and `quality`, saying they print JSON for tools and name the options from check 6. |

## Plan

- **Approach:** each PR is a screen-by-screen edit with its own tests. The case screen keeps the first (unanswered) payload so the question, its readings and their outcomes stay on screen after an answer; Undo reruns with that line's answer removed. New words are built from payload fields (rules' approved basis, alternatives, plan rows, `child`), each with its `data-path`, so a displayed fact still cites its source.
- **Files and conflicts.**
  - A: `web/screen.tsx`, `question.tsx`, `trace.tsx`, `limits.tsx`, new `web/case.css` (imported by `screen.tsx`), and the payload field `child` in `src/types.ts` and `casePayload` in `src/server/api.ts`.
  - B: `web/main.tsx`, `index.html`, `screen.css`, `ops.tsx`, `format.ts`, `api.ts`, a new `web/nav.tsx` (rendered by `main.tsx` above any screen, so `screen.tsx` gets no nav edit), `src/server/ops.ts`, `vite.config.ts`, and the payload field `reader` in `src/types.ts` and `src/server/api.ts`.
  - C: `src/cli.ts`, `src/decide/inputs.ts` (date message), the replay-miss message, `README.md`.
  - **Shared:** `src/types.ts` and `src/server/api.ts` are edited by A (`child`) and B (`reader`), on separate lines of `CasePayload` and `casePayload`. A merges first; B rebases and resolves a one-line overlap if there is one. `screen.tsx` holds item 10's case-screen message, which A owns because it rewrites `confirm`. `screen.css` is B's alone: A's styles go in `case.css`.
- **Reuse:** native `<details>`, `<fieldset>`, `<nav>`, `maxlength`, `@media`, `overflow-wrap`, `Intl` dates already used by `When`. `parseArgs` stays; one top-level error handler in `cli.ts` replaces the traces.
- **New dependencies:** none.
- **Size:** A about 350 changed lines, near the cap; if it passes 400, split before review into A1 (items 1, 2, 5, 10's case message) and A2 (3, 13 to 16), A1 first. B about 300, C about 120.
- **Out of scope:** a "send to senior nurse" action; a mobile design beyond stacked columns; the P3 items 18 to 30 (including the README's "opens" wording, the home page, the `?` shortcuts and the live region); an engine change; an age in years; showing "11 Mar" as the date without P5.

## Tasks

Test-first. The three tables edit different files; no group edits another's.

### PR A: case screen clarity

| # | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- |
| A1 | The question stays after an answer; Undo answer (checks 1, 5) | A | | [ ] |
| A2 | Outcomes beside each answer, kept after answering (check 2) | A | | [ ] |
| A3 | Proposed-rule line on the plan row (check 3) | A | | [ ] |
| A4 | `child` in the payload; header and "already passed" (checks 15 values, 16) | A | | [ ] |
| A5 | Trace in words (check 15) | A | | [ ] |
| A6 | R6 wording on dose 2 rows (check 14) | A | | [ ] |
| A7 | Lead note beside the plan (check 13) | A | | [ ] |
| A8 | Rerun-failed message (check 10, case side) | A | | [ ] |

### PR B: navigation, layout and errors

| # | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- |
| B1 | The case API serves generated cases by code; payload `reader`; label (check 4) | B | | [ ] |
| B2 | Nav links on the case, ops and error screens; case ids as links (check 4) | B | | [ ] |
| B3 | Viewport meta, stacked columns, wrapping (checks 8, 9 layout) | B | | [ ] |
| B4 | Basis `maxlength` and server limit (check 9) | B | | [ ] |
| B5 | Unreachable versus refused messages on ops and the page errors (check 10) | B | | [ ] |
| B6 | Waiting count, overlap note, plain words (check 11) | B | | [ ] |
| B7 | Skip link and landmarks (check 12) | B | | [ ] |

### PR C: CLI and README

| # | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- |
| C1 | One-line replay-miss error with the working options (check 6) | C | | [ ] |
| C2 | One-line errors for all bad input; "not a real date" (check 7) | C | | [ ] |
| C3 | README commands (check 17) | C | | [ ] |

## Spec review

## Verification

## Code review
