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
| 6 | C | `pnpm --silent cli assess gen-037 --cases data/generated` (`--silent` leaves out pnpm's own lines) with the default settings prints one line naming the case and label and the recovery command, exit 1, no stack trace. Running the printed command prints the assessment as JSON. A bare `pnpm --silent cli assess gen-037` is the ordinary unknown-case error (check 7). |
| 7 | C | Unknown case, missing `--approvals` file, `--answer S1-L9=2025-01-01` (names no entry), unknown option and unknown model label each print one plain line and exit 1 with no stack trace; a missing or extra argument, or an option the command doesn't take, prints one usage line and exits 2. `--answer S1-L4=31/02/2025` says the expected format is YYYY-MM-DD; `--answer S1-L4=2025-02-31` names the calendar error (not a real date). |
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
| A1 | The question stays after an answer; Undo answer; one request at a time; later questions shown (checks 1, 2, 5) | A | No "Undo answer" button after Confirm (`Unable to find role=button name "Undo answer"`); question card gone after a date answer; test of two successive questions expected two cards | [x] |
| A2 | Outcomes beside each answer, kept after answering (check 2) | A | `expected 'Booklet line 4 reads 03/04/2025. Is i…' to match /4 Mar 2025.*Doesn't count.*21 days from S1-L3/` | [x] |
| A3 | Proposed-rule line on the plan row, from the rule's own status (checks 3, 15) | A | `AssertionError: measles: expected '1 Apr 2025' to contain '1 Apr 2025 is the earliest date that works under both readings of proposed rule P5. P5 is awaiting approval.'` | [x] |
| A4 | `child` and the per-row visit label in the payload; header and label (checks 15 values, 16) | A | `expected undefined to deeply equal { dob: '2023-06-15', visit: '2025-05-20' }` (payload.child); header test: `Visit date: 20 May 2025` not found | [x] |
| A5 | Trace in words (check 15) | A | `expected [ 'S1-L3', 'S1-L4', …, 'alias:Priorix v1 → Priorix v1 → measles, mumps, rubella' ] to equal [ …, 'Priorix is read as measles, mumps, rubella' ]`; rules chip `R2 v1 approved` lacked `: <basis>` | [x] |
| A6 | R6 wording on dose 2 rows (check 14) | A | `expected 'MMR, MMRVFlag: R6 v1. NCIS: MMRV planned as dose 1 at 12-47 months is flagged for clinical advice and consent' to contain '… consent If MMRV is chosen, it also gives varicella dose 1.'` (lead-01 and hard-01) | [x] |
| A7 | Lead note beside the plan (check 13) | A | `Unable to find an element with the text: The parent recalls a dose (S2-L1, S2-L2) that is not on the record, and the plan ignores it. Ask the family for that clinic's record.` | [x] |
| A8 | Rerun-failed message (check 10, case side) | A | With the server refusing, no "The answer was not saved. The server could not assess it; try again."; unreachable test also had no matching message | [x] |

### PR B: navigation, layout and errors

| # | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- |
| B1 | The case API serves generated cases by code from the two fixed roots; payload `reader`; response, masking, invariant 8 and no-recording tests (check 4) | B | `expected 404 to be 200` for `gen-001`; `reader` undefined on a demo payload | [x] |
| B2 | Nav links on the case, ops and error screens; case ids as links (check 4) | B | `Cannot read properties of null (reading 'getAttribute')`: a case id on the operations view was not in a link; `Failed to resolve import "./nav.tsx"` for the page navigation; the case screen had no reader label (`expected 'AssessmentDoses on the record…' to contain 'Read by code, no model.…'`) | [x] |
| B3 | Viewport meta, stacked columns, wrapping (checks 8, 9 layout) | B | `expected … to contain '<meta name="viewport" …'`; no `@media (max-width: 48rem)` rule stacking `.case`. Seen in the browser at 1440 and 390 px: page width equals window width on the case, operations and error screens | [x] |
| B4 | Basis `maxlength`, limit text, fixed 400 at 501 (check 9) | B | A basis of 501 characters was accepted (`expected 200 to deeply equal { status: 400, … basis_too_long }`); `expected -1 to be 500` for the field's `maxLength` | [x] |
| B5 | Unreachable versus refused messages on ops and the page errors (check 10) | B | Unable to find `Nothing changed. The server could not be reached; try again.` (the old text named only role and basis); `Problem` was not exported by `./nav.tsx` | [x] |
| B6 | Server waiting total, overlap note, plain words (check 11) | B | `expected undefined to be 219` for the served `waiting`; the opening line and the two explanations were not on the view | [x] |
| B7 | Skip link first in tab order, landmarks (check 12) | B | `Failed to resolve import "./nav.tsx"`: no skip link before the navigation, no focus move to the approvals section | [x] |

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

### PR C

Verified commit `0a63340` from a fresh clone with no `.env` and a clean environment containing only the shell path and home directory. Where the QA notes omitted argument values, used `missing.json`, `unknown`, and the line-9 date from check 7.

| Check | Command | Exit | Application error line |
| --- | --- | --- | --- |
| 6, F1 | `pnpm cli assess gen-037 --cases data/generated` | 1 | `gen-037 has no recording for the hand-authored label; to replay the committed recordings, run: DOSE_DESK_MODEL=small pnpm cli assess gen-037 --cases data/generated --recordings data/recordings` |
| F1 | `pnpm cli assess hard-01 --recordings data/recordings` | 1 | `hard-01 has no recording for the hand-authored label; to replay the committed recordings, run: DOSE_DESK_MODEL=small pnpm cli assess hard-01 --cases data/cases --recordings data/recordings` |
| 6, 7 | `pnpm cli assess gen-037` | 1 | `unknown case gen-037: there is no data/cases/gen-037` |
| 7, F2 | `pnpm cli assess nope-01` | 1 | `unknown case nope-01: there is no data/cases/nope-01` |
| 7, F2 | `pnpm cli assess hard-01 --approvals missing.json` | 1 | `ENOENT: no such file or directory, open 'missing.json'` |
| F2 | `pnpm cli assess hard-01 --answer garbage` | 1 | `--answer garbage: expected S1-L<n>=YYYY-MM-DD or "S1-L<n>=I don't know"` |
| 7, F2 | `pnpm cli assess hard-01 --answer S1-L9=2025-01-01` | 1 | `S1-L9 names no entry` |
| 7, F2 | `pnpm cli assess hard-01 --bogus` | 1 | `Unknown option '--bogus'. To specify a positional argument starting with a '-', place it at the end of the command after '--', as in '-- "--bogus"` |
| 7, F2 | `DOSE_DESK_MODEL=unknown pnpm cli assess hard-01` | 1 | `DOSE_DESK_MODEL must be one of hand-authored, small, mid, large` |
| 7, F2 | `pnpm cli assess hard-01 --answer S1-L4=31/02/2025` | 1 | `--answer S1-L4=31/02/2025: expected S1-L<n>=YYYY-MM-DD or "S1-L<n>=I don't know"` |
| 7 | `pnpm cli assess hard-01 --answer S1-L4=2025-02-31` | 1 | `--answer S1-L4=2025-02-31: 2025-02-31 is not a real date` |

**Checks 6 and 7: FAIL for the one-line requirement.** Every command above had empty stdout and four stderr lines: the script echo, `.env not found. Continuing without it.`, the application error shown above, and `[ELIFECYCLE] Command failed with exit code 1.` There were no stack traces. Both date messages passed the specified wording.

**Printed recovery:** The exact `gen-037` command above exited 0 with 308 lines of valid JSON on stdout. The assessment contained `"kind": "assessed"`, three entries, four verdicts and four plan rows. The exact `hard-01` command above exited 1 with empty stdout and the same four-line stderr pattern. Its application error said `hard-01 has no recording for the small label` and repeated the same recovery command. The ordinary `pnpm cli assess hard-01` exited 0 with 445 lines of valid assessment JSON.

**Check 17, F3: PASS for the new commands; FAIL for the stated one-line error behavior.** The generated example in the README is identical to the working recovery command. Successful CLI commands had the script echo and missing-`.env` notice on stderr.

| Fresh-clone command | Exit | Output |
| --- | --- | --- |
| `pnpm install --frozen-lockfile` | 0 | Lockfile passed policy checks; install completed with a pending build-script approval notice. |
| `pnpm demo` | 0 | Printed the three scenes in 53 lines; reproduced `docs/demo.txt` byte for byte. |
| `pnpm eval` | 0 | Script echo only; reproduced `evals/results.md` byte for byte. |
| `pnpm cli assess routine-01` | 0 | 376 lines of valid assessment JSON. |
| `pnpm cli quality hard-01` | 0 | 15 lines of valid JSON with case and quality fields. |
| `pnpm cli quality` | 0 | 46 lines of valid JSON containing an array of case quality reports. |

`pnpm check` with default concurrency exited 1: `Test Files 2 failed | 69 passed (71)`, `Tests 2 failed | 719 passed (721)`. The demo test exceeded its five-second timeout, and the operations approval test did not find the confirmation text.

The four-worker retry exited 1: `Test Files 2 failed | 69 passed (71)`, `Tests 4 failed | 717 passed (721)`. The generator timed out and its temporary-directory check found a remaining entry. Two recording-scan tests also timed out.

The eight-worker retry exited 1: `Test Files 1 failed | 70 passed (71)`, `Tests 1 failed | 720 passed (721)`. One recording-scan test exceeded its five-second timeout.

The serial retry in a private temporary directory exited 1: `Test Files 1 failed | 70 passed (71)`, `Tests 2 failed | 719 passed (721)`. Two recording-scan tests exceeded their five-second timeouts. The pre-commit check remains red, so the verification notes are uncommitted.

### PRs A and B, on the running app

Verified on 2026-12-19 at `origin/main` `416de4b` (all three PRs merged), with no `.env`, by two testers. They drove the app in a browser at 1440, about 900 and 390 px. Demo cases routine-01, hard-01 and lead-01 were tested, plus generated gen-022 (settled), gen-061 (held) and gen-177 (escalated), opened from the operations view.

| Check | Result | What was seen |
| --- | --- | --- |
| 1 | PASS | hard-01: the card stays after Confirm. 4 Mar then 3 Apr changes every S1-L4 verdict, and Undo returns to needs review with no reload. After a failed request, the form returns to the saved answer. |
| 2 | PASS | Both readings' outcomes ("Doesn't count, 21 days from S1-L3" and "Counts, 51 days from S1-L3") show before and after answering, each naming its line. |
| 3 | PASS | After 4 Mar, the MMR plan rows read "1 Apr 2025 is the earliest date that works under both readings of proposed rule P5. P5 is awaiting approval." routine-01 shows none. |
| 4 | PASS | Every case id in the operations view is a link. A generated case opens labelled "Read by code, no model. Excludes the simulated approvals made on the operations page." One navigation is on every screen, and the back button works. Unknown and path-like ids get one plain message with the navigation kept. |
| 5 | PASS | After "I don't know": "Next step: ask a senior nurse to check the booklet. This case stays held for review until a date is confirmed." |
| 8 | PASS, after the fixes below | The viewport tag is present, and the page width equals the window at 390 and 900 px. Before the fixes, the case columns were cramped at about 900 px and the clinic table clipped its Escalated column at 390 px. The case plan table still scrolls inside its card at 390 px (a follow-up, not a page scroll). |
| 9 | PASS | The field says "At most 500 characters" and stops at 500. A 501-character basis sent by script is refused with "The basis is over 500 characters". 500 characters with no spaces wrap without widening the page. The 413 message can't be sent from the form and is covered by its unit test only. |
| 10 | PASS | Server stopped: "could not be reached; try again" on both screens, keeping the last good state. A refused approval names the role, the basis and that it must name no patient. A double click records one approval. |
| 11 | PASS | "219 cases wait for a person: needs review 159, escalated 60. Start with escalated." It becomes 189 after approving the waiting mapping. The overlap, escalated and settled explanations are shown. |
| 12 | PASS | The first Tab is "Skip to approvals", and Enter moves focus to the approvals section. Each section is a labelled region with a heading. |
| 13 | PASS | lead-01: "The plan does not use a parent's recollection. Ask the family for that clinic's record.", with each recollection listed. |
| 14 | PASS | The R6 explanation ("If MMRV is chosen, it also gives varicella dose 1.") is on dose 2 rows only. |
| 15 | PASS | The trace reads in words, e.g. "Priorix is read as measles, mumps, rubella", with the child's dates given. |
| 16 | PASS | The header shows the visit date and date of birth. Rows read "Due before the visit date". |

Small fixes made during this pass, in this PR:
- a space between a line id and its antigens in an answer's outcome;
- the case columns stack below 1024 px;
- the clinic table fits three status columns at 390 px;
- case ids stay on one line.

## Code review

### PR C

Review (request changes, 3 findings) and the verifier's failures, resolved test-first:

1. **Extra lines from the wrapper.** pnpm's script echo and lifecycle error are not ours, so the README and checks 6 and 7 use `pnpm --silent cli` (pnpm 12's `-s` does not silence them) and the regression tests run that entry point. The `.env not found` notice was node's own `--env-file-if-exists` flag; the script now preloads `src/load-env.ts`, which reads a `.env` only if there is one. Loading it inside `cli.ts` was tried and rejected: it broke the existing invariant that only the script reads `.env` (spec 005 check 3). Result: an error is one line on stderr with a non-zero exit.
2. **Replay miss.** Handled after the normal case checks and the failed-run log: the CLI catches the agent's miss, so an empty case directory reports its missing booklet and the run is logged. The generated-case fallback is offered only under `data/generated` and only when it differs from the command that failed; it keeps `--cases`, `--approvals`, `--answer`, `--travel` and `--runs`, quotes paths, and is tested by running the printed command. A demo case with a wrong `--recordings` root gets a plain message. The request hash stays in the line, which the replay invariant tests read.
3. **Other bad input.** Extra positionals, an unknown command, a missing case and assess options on `quality` print one usage line and exit 2; the README says so.

The verifier's `pnpm check` failures were load, not defects: the demo test, the operations approval test and the recording-scan tests timed out or missed text at load average about 55, each passing alone. One failure was real, from the first attempt at item 1 (the `.env` invariant above), and is fixed. `VITEST_MAX_WORKERS=3 pnpm check` passes: 71 files, 729 tests.


Re-review (request changes, 4 findings):

1. **Tests read the checkout's `.env`.** The CLI tests now run the documented script in a temporary project with no `.env`: its script points at this checkout's source and its `data` is a link to the committed data, so relative paths in the printed recovery command still resolve. The direct-entry isolation test is kept.
2. **A `.env` that is a directory.** Not adopted: too unlikely to guard against; an absent file is already optional.
3. **Recovery for a case outside the generated directory.** A case id holding a path separator or `..` is a usage error (exit 2, one line) before any file is read, which closes the outside-directory case; tested with `../cases/hard-01`.
4. **Missing option value.** A parse error for an option with no value now prints the usage line and exits 2; an unknown option still exits 1.

**PR B.** Review (approve with changes, 1 finding), resolved test-first:

1. **The 400 message named a cause that is often not the cause.** Every `invalid_input` read "it needs the role medical lead and a basis", but the server also answers it for a basis holding a case's identity value and for an item that is not a mapping awaiting approval, where the person had already given both. The sentence is now true for all of them: "Nothing changed. The approval was refused: check that the role is medical lead, and that the basis is filled in and names no patient." No new error code. Red: the refused-approval test, with a basis holding an identity value, did not find the new text.

The reviewer probed the response boundary and found nothing: encoded, dotted, separator and case-changed ids, `index.json`, `recordings` and GET all gave the fixed 404; `/@fs` and `/data/generated` file requests were refused or gave only the page shell; all 300 generated cases were posted and none of the 300 responses held its own id or name; every `reader` was `code`; the run log held no identity value.

**PR A.** PR A1 and PR A2 shipped as one PR (A1 `07bb7f9`, then A3 to A7 and the fixes below, all on `feat/013-qa-fixes-a2`). The A1 review (approve with changes) had two findings:

1. **F1, a refused or unreachable rerun left the unsaved answer chosen.** Resolved: a failure count in the form's key puts the card back to the saved answer. Red: after a refused rerun the checked radio was `2025-04-03`, not "I don't know"; after an unreachable one it was `2025-03-04`, not none. Both now asserted.
2. **F2, an answer's outcome was the first verdict's, with no antigen.** Resolved: each reading lists its outcomes per verdict with the antigens they belong to; only identical outcomes and intervals are shown once, naming all their antigens. Red: a fixture where measles and mumps disagree on 4 Mar showed one outcome and no antigen. A new test asserts both are shown, and the paths of the antigens are checked.

The A2 review (request changes, 3 findings), resolved test-first:

1. **An outcome didn't say which dose it was about.** The same antigen on two doses can differ (three MMR entries: with S1-L4 read 4 March, S1-L4 doesn't count and S1-L5 does). Each outcome now shows its verdict's line beside the antigens, from its payload path, and a three-entry fixture asserts each outcome against its line.
2. **The lead note misattributed a recollection.** It cited S2-L1 and S2-L2 as a recalled dose; S2-L1 is a recall and S2-L2 an uncertainty, and a lead id alone doesn't show a dose is missing. The note now says the plan does not use a parent's recollection, keeps the request for that clinic's record, and lists each lead in its own masked wording; with the evidence withheld it lists the lines only.
3. **The screen invariant test exempted every vaccine cell.** Restored: vaccine names, flags and advice are compared on all rows again. Only the two sentences the screen adds (R6's explanation and the proposed-rule line) are read apart, against explicit fixture expectations for lead-01 and hard-01 (R6 and P5) and what a status or date mutation may change in them. Checked by sabotage: making R6's explanation show on every row fails five tests.
