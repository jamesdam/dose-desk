# 009. Operations view, where approving a mapping reruns cases

- **Issue:** #10 · **Critical:** no · **Invariants:** 2, 5, 6, 8, 9, 11, 12 (and 1, 7 kept) · **ADRs:** 0008, 0010, 0011
- **Approved:** coordinator, delegated by project owner, 2026-12-18. Decisions: 1a (code-read pointers, no model, labelled), 2a (computed on request), 3a (approvals as screen state, server-dated), and the review decisions as recorded.

## Where things stand

- **The data.** S5a's 300 cases in `data/generated/` cover 20 clinics, each listed with its clinic and visit in `index.json`. Spec 008's `qualityOf` reports each case's record problems with no model.
- **No recordings.** Generated cases have none, so `runCase` stops at a replay miss (spec 007).
- **Code-read pointers.** The tests already assess every generated case without the model: `test/generated.ts` points code at each booklet line that may record a dose, then runs `verify` and `decide`.
- **Approvals today.** `approvalsFrom` validates records at the boundary (ADR 0011). The case screen's API accepts none.
- **Measured at `f47f433`,** with that path and the case status rule below:

  | | Settled | Needs review | Escalated |
  | --- | --- | --- | --- |
  | No approvals | 81 | 159 | 60 |
  | `alias:MMR-II` approved | 111 | 129 | 60 |

  - Exactly 30 cases change, each from needs review to settled.
  - Assessing the 300 cases twice, reading their quality reports and writing one log line takes 1.1 s.
- **Why the 159 + 60 cases are held** (a case can have several reasons):

  | Reason, from the assessment | Cases |
  | --- | --- |
  | Date not read (escalated, `entry_unreadable`) | 60 |
  | Possible same dose to confirm (invariant 5) | 60 |
  | Product name awaiting approval (`alias:MMR-II`) | 30 |
  | Unknown product, nothing to approve | 30 |
  | Proposed rule P4 / P1 / P3 | 27 / 9 / 9 |
  | Date question open | 10 |

  Every held case has at least one reason.

## Decisions for the human

1. **How generated cases are assessed with no recordings.**
   - (a) **Code-read pointers, no model.** The `test/generated.ts` path moves into `src/run.ts` as `assessByCode`. The payload says `reader: 'code'`, and the screen says "Read by code, no model. Generated cases have no recordings: every booklet line that may record a dose is taken as an entry."
   - (b) **Record once** in `record` mode: 300 recordings.
     - It needs a key and money.
     - Every committed recording needs a leak review.
     - Any prompt change means recording all 300 again (ADR 0008).
   - **Recommend (a).** Code decides the verdict either way (invariant 1), and the view is about counts and a rerun that makes no model call. A model's pointers on these cases belong to S5d's variants 2 and 3.
2. **Precomputed or computed on request.** The issue's note says "precomputed over S5a data".
   - (a) **On request.** `POST /api/ops` assesses the 300 cases under the approvals sent, and with none for the "before" column: 1.1 s, measured as above.
   - (b) **A committed snapshot** (`data/ops.json`) written by a script, with a test that it equals a fresh run. Only the approval rerun is live.
   - **Recommend (a).** The precomputed part is the evidence, S5a's committed cases. Numbers computed on request can't go stale, and there is no second copy to test.
3. **Where the approval record lives.**
   - (a) **Screen state.** The browser keeps `{ item, role, basis }` and sends it with each `POST /api/ops`, as the case screen does with answers. A reload clears it.
   - (b) **A gitignored file** (`runs/approvals.json`) appended by the API. It survives a restart, but adds file writes, concurrency and a reset step.
   - (c) **Change the knowledge file** (`status: 'approved'` in `products.ts`). Ruled out: ADR 0011 makes an approval an input that creates no new version.
   - **Recommend (a).** Nothing committed changes, and the same inputs on the same day give the same payload (invariant 9).

**Recorded decisions** (coordinator, delegated by the project owner, 2026-12-18, from the spec review):
- **Only mappings are approved here.** The endpoint accepts only an alias that the no-approvals run lists as awaiting approval (today `alias:MMR-II` v1). Proposed rules and policies (P1–P5, `possible-same-dose`) are refused with a fixed error, per the recorded demo decision (QUESTIONS.md, "Demo approval").
- **The server dates every record.** It stamps each record it runs with the calendar date in `Asia/Singapore` (through `Intl`; the clock is passed in, so tests fix it), and adds `simulated: true`. A record from the browser carries no date, so a date field is refused as an extra field. The payload returns the records the server used. The date and role are recorded, not proven (ADR 0011). The screen says the approval lasts until reload and changes no knowledge file.
- **One log per ops request.**
  - The log goes to the `runs` directory given, with `reader: 'code'`, the approvals used and the case count; there is no file per case.
  - `reader` is a literal in the `LogEvent` type.
  - A basis that the leak scan finds an identity value in, for any of the 300 cases, gets the fixed 400.
- **An unconfirmed possible same dose holds its case.** A case is `settled` only when no verdict and no plan is `needs_review` and it has no `proposedLinks` pair: a person must confirm a pair (invariant 5). It is `escalated` when it isn't assessed, and `needs_review` otherwise. Recorded in QUESTIONS.md.
- **PR A splits into A1 and A2** (below).

## Outcome and checks

Marcus opens the operations view at `/?view=ops` and sees, for November 2026 across 20 clinics:
- case counts by clinic and status;
- why cases are held;
- what waits for approval;
- estimated nurse time, with each assumption labelled.

Dr Nair approves `alias:MMR-II` there, and the 30 affected cases rerun with no model call. Their statuses are shown before and after.

| # | PR | Acceptance check |
| --- | --- | --- |
| 1 | A1 | **One code path, labelled.**<br>• `assessByCode(caseDir, inputs)` reads, masks, points at every line that may record a dose, then verifies and decides. It never builds a model client.<br>• `test/generated.ts` calls it. Tests that edit a booklet write the edited case to a temporary directory.<br>• The red test pins `79118dd2…8dd78`: the sha256 of the 300 assessments at `f47f433`, each `JSON.stringify` plus a newline, in case order. |
| 2 | A1 | **The ops payload is built on the server.** `opsPayload(approvals, { cases })` returns (A2 adds `today`, which stamps the records, and `changes`):<br>• `reader: 'code'`, the period (first and last visit in `index.json`), `clinics` (the count) and `approvals` (the records used);<br>• `byClinic`: per clinic and status, a `count` and its `cases`, plus each status's total, with its `count` and `cases`;<br>• `held`: each reason in the table above, `{ reason, item?, count, cases }`, taken from the assessment only: `reason`, `awaitingApproval`, `question`, `proposedLinks`, and for mappings its unsupported entries' `awaitingApproval`. `qualityOf` ignores approvals, so it would still list an approved mapping; a test checks the mapping's cases equal `qualityOf`'s with no approvals;<br>• `awaiting`: `{ item, kind: 'mapping' \| 'rule', count, cases }` from both sources;<br>• `recordProblems`: one entry per `Quality` field, `{ field, count, cases }`;<br>• `time`: each assumption `{ status, minutes, source: 'assumption' }`, and `total` with its terms;<br>• `changes` (A2): `{ count, cases: [{ case, clinic, before, after }] }` against the no-approvals run.<br>Every list has its `count`. |
| 3 | A1 | **Every number traces to rows.** Tests over the 300 cases:<br>• each `count` equals its list's length;<br>• the `byClinic` lists partition the case ids in `index.json`, and the totals are 81 / 159 / 60;<br>• every held case has at least one `held` reason, and only held cases appear there;<br>• `held` is typed from assessment fields, so a record problem such as `missingLot` can't be a reason;<br>• each `recordProblems` list is exactly the cases whose `qualityOf` field is non-empty;<br>• `total` is the sum of each status's count times its minutes. |
| 4 | A2 | **The boundary.** `POST /api/ops` takes `{ approvals: [{ item, role, basis }] }`. Each record is stamped with the fixed test date and `simulated: true`, then checked with `approvalsFrom`. These get 400 with a fixed body:<br>• a blank basis;<br>• another role;<br>• an unknown, approved or stale item;<br>• a record for P4, or any item that isn't an awaiting mapping;<br>• a `date` or any other extra field;<br>• a basis holding a case's identity value.<br>Content type and body size are checked as on the case API (spec 006, check 2). |
| 5 | A2 | **The rerun** (ADR 0011 tests), with a temporary `runs` directory:<br>• approving `alias:MMR-II` changes exactly 30 cases, each from `needs_review` to `settled`, and they are exactly the mapping's `awaiting` cases;<br>• every other case's assessment is byte-identical;<br>• the same records in any order give a byte-identical payload;<br>• no request reads a recording or builds a model client;<br>• every held case still has a `held` reason under the approval;<br>• one log line per request, with `reader: 'code'`, the approvals and the case count.<br>The existing invariant 8 guards cover the new files. |
| 6 | B | **Invariant 2 on the view.** The view renders only the payload: no date arithmetic, no status or rule logic, and no counting (`length`, `reduce` or `filter` on payload lists). Every number, date and status word on screen is found at a named payload path. Changing any one count in the payload changes the screen. |
| 7 | B | **What the view shows.**<br>• A header with the period, `clinics` and the reader label of decision 1.<br>• A clinic × status table, with the status rule beside it tagged "Assumption".<br>• "Why cases are held", the `held` reasons ranked by count.<br>• "Waiting for approval": each `awaiting` item. A rule shows "Proposed, not yet approved" and no form.<br>• "Record problems", unranked, with "A case can have several; not all hold a case."<br>• Time: each assumption tagged "Assumption, illustrative", and the total tagged "Illustrative: built from the assumptions above".<br>Each count is a `details` whose `summary` is the number and whose body lists the case ids. |
| A1-F1 | A1 | PR A1 code review, finding 1: `assessByCode` escalates with `identity_leak` when an identity value survives masking, as `runCase` does (`src/run.ts`, `test/ops/code-reader.test.ts`) | A1a | `code-reader.test.ts`: gen-001 with its name upper-cased was `{ kind: 'assessed', … }` where `{ kind: 'escalated', reason: 'identity_leak', lines: [] }` was expected | [x] |
| A1-F3 | A1 | PR A1 code review, finding 3: `index.json` needs at least one row, each visit a real date (`isCalendarDate`), or the payload fails loudly (`src/server/ops.ts`, `test/ops/payload.test.ts`) | A1b | `payload.test.ts`: a visit `1/11/2026` was accepted, and the run failed later with `ENOENT` instead of an error naming `index.json` | [x] |
| A2-F1 | A2 | PR A2 code review, finding 1 (critical): `bodyOf` keeps the byte limit, collects the bytes and decodes them once, refusing a body that isn't UTF-8 with the fixed 400; the case screen's test server replays bytes, as a request arrives (`src/server/api.ts`, `test/ops/api.test.ts`, `web/question.test.tsx`) | A2a | `api.test.ts`: a no-break-space basis split inside its character got `{ status: 200 }` where 400 was expected; a basis split inside `ü` came back as `gepr\u…` with replacement characters; a 0xFF byte got 200 | [x] |
| A2-F2 | A2 | PR A2 code review, finding 2: the body may hold only `approvals`, and each item only `id` and `version`, or the fixed 400 (`src/server/ops.ts`, `test/ops/api.test.ts`) | A2a | `api.test.ts`: a body with a root `date` got `{ status: 200 }` where 400 was expected; so did an item with a `date` | [x] |
| A2-F3 | A2 | PR A2 code review, finding 3: the Singapore date is built from the formatter's year, month and day parts, Gregorian with Latin digits, whatever a locale's display order; the server's formatter is month/day/year, so the midnight test covers another order (`src/server/ops.ts`, `test/ops/api.test.ts`) | A2a | `api.test.ts`: `TypeError: isoDateOf is not a function`; the date was the `en-CA` display string cast to a date | [x] |
| 8 | B | **Approve.** A `form` for the mapping holds:<br>• the item `alias:MMR-II v1`, with "Proposed, not yet approved";<br>• a `select` for the approver role (empty first, then "medical lead");<br>• a `textarea` for the basis.<br>"Approve" stays `disabled` until both are filled, with "Give a basis and the approver role to approve." linked by `aria-describedby`. On submit the view reruns with the record. It renders the record from the payload's `approvals` (role, date, basis), with "Simulated approval. Kept on this page only: a reload clears it. No rule or product file changes." A table then lists `changes` with clinic and status before and after. Everything works by keyboard, with native elements only. |
| 9 | B | **Screenshots** from a real browser, in the PR:<br>• the view before approval;<br>• the form with the button disabled and its message;<br>• the view after approval, with the before/after table. |

## Plan

- **Approach:**
  - `src/run.ts` gains `assessByCode`, sharing `sourcesOf` with `runCase`. `dosePointers` moves next to `mayRecordDose`.
  - `src/server/ops.ts` builds `opsPayload` from `index.json`, `assessByCode` and `qualityOf`, and holds the `POST /api/ops` handler. `vite.config.ts` mounts it, reading `data/generated`.
  - `web/ops.tsx` renders the payload. `web/main.tsx` routes `?view=ops` and adds the link.
  - One endpoint, not a separate one that creates a record: the server dates every record anyway.
- **Time assumptions** (QUESTIONS.md), each shown as "Assumption, illustrative":
  - settled, 5 minutes;
  - needs review, 20 minutes, including the senior nurse's time;
  - escalated, 30 minutes.

  Week 1 discovery (brief.md) times real cases to replace them.
- **Reuse:** `verify`, `decide`, `qualityOf`, `approvalsFrom`, `leaks`, the case API's boundary helpers (`bodyOf`, the content type check), `Intl.DateTimeFormat` for the Singapore date, and `web/format.ts` for dates and status words. Native `form`, `select`, `textarea`, `details` and `button`. Nothing hand-written beyond the payload builder, one handler and one component.
- **New dependencies:** none.
- **Feeds S5d (#11) without building it.** The harness may import `assessByCode` from `evals/` as a labelled code-reader variant. The ops payload holds no ground truth, and scoring stays in `evals/`.
- **Out of scope:**
  - a case screen for generated cases;
  - approving rules or policies;
  - keeping approvals across reloads;
  - recordings for generated cases;
  - charts (counts are tables);
  - access control: the role is a recorded field (ADR 0011).

## PR split

| PR | Holds | Checks | Tasks | Size |
| --- | --- | --- | --- | --- |
| A1 | `assessByCode` and `opsPayload` | 1–3 | 1, 2 | about 350 lines |
| A2 | The handler, `changes`, the rerun and the log | 4, 5 | 3, 4 | about 250 lines |
| B | The view; closes #10 | 6–9 | 5–10 | about 400 lines planned; +705 delivered, unsplit (deviation 1) |

## Tasks

Test-first; tasks in the same group touch disjoint files.

| # | PR | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- | --- |
| 1 | A1 | `assessByCode` in `src/run.ts`; `test/generated.ts` uses it; the pinned sha256 holds (check 1) | A1a | `test/ops/code-reader.test.ts`: `TypeError: assessByCode is not a function`; `src/run.ts` had no code reader | [x] |
| 2 | A1 | `opsPayload`: clinics, statuses, held reasons, awaiting items, record problems and time, each list with its count (checks 2, 3) | A1b | `test/ops/payload.test.ts`: `Cannot find module '../../src/server/ops.ts'`; no payload existed | [x] |
| 3 | A2 | `POST /api/ops`: server-dated records, mappings only, the boundary errors and the leak-scanned basis (check 4) | A2a | `test/ops/api.test.ts`: `TypeError: opsApi is not a function` in all 14 tests; no endpoint existed | [x] |
| 4 | A2 | `changes`, the ADR 0011 rerun tests and the one log line (check 5) | A2b | `test/ops/rerun.test.ts`: `expected undefined to deeply equal { count: +0, cases: [] }` (no `changes`), and `expected [] to have a length of 2 but got +0` (no log) | [x] |
| 5 | B | The view renders the payload; invariant 2 test (checks 6, 7) | B1 | `web/ops.test.tsx`: `Failed to resolve import "./ops.tsx"`; `web-guard.test.ts`: the three probes on `web/ops.tsx` reported no `no-restricted-properties` or `no-restricted-syntax` | [x] |
| 6 | B | The approve form: disabled with its message, rerun, the record and before/after table (check 8) | B1 | `web/ops-approve.test.tsx`: `Expected container to be an Element … but got null` in all three tests; the mapping had no form | [x] |
| 7 | B | Screenshots from a real browser (check 9) | B2 | No red test: screenshots, not behaviour. `docs/screenshots/ops-before-approval.png`, `ops-approve-disabled.png` and `ops-after-approval.png`, from a real browser at 1280 px wide, synthetic cases only, text chunks and colour profile stripped; linked from the PR | [x] |
| 8 | B | Code review F1: one test renders a payload whose numbers are all distinct, with one approval and unusual before/after statuses, and finds each at its path; it replaces the seven-path test (check 6) | B3 | It passed on the view, so the red is the review's four mutations to `web/ops.tsx`, each run against it: `changes.count: expected '2' to be '1102'` (count of `changes`), `time.total.terms.0.count: expected '81' to be '1096'` (a term counted from `totals`), `changes.cases.0.after: expected '✓ Settled' to be '↑ Escalated'` (a status rule), `time.assumptions.0.minutes: expected '1097' to be '1092'` (minutes read from a term) | [x] |
| 9 | B | Code review F2: after an approval, focus moves to the Approvals heading and a polite live region announces the result (check 8) | B3 | `web/ops-approve.test.tsx`: `expected <body>…</body> to be <h2 id="approved"></h2>` (focus fell to the page), and `Unable to find an accessible element with the role "status"` (no live region). Also checked in a real browser: Tab to Approve, Enter, focus on the Approvals heading and the message in the status region | [x] |
| 10 | B | Code review F3: the global 30 s test timeout is removed; slow tests keep their own limits | B3 | No red test: configuration. With the default 5 s limit the suite passed 581/581 three times in a row. Slowest: 4.9 s `rerun.test.ts` (own 30 s limit), 3.9 s `ops-approve.test.tsx` (own 40 s), 3.8 s `api.test.ts`'s dated-approval test, which assesses the cases twice per request and now has the 30 s limit its siblings have; everything else under 3.1 s | [x] |


### Deviations in PR B

1. **Size.** +705 −20 lines without the screenshots, against about 400 planned, and not split. `web/ops.tsx` is 329 lines of plain rendering, 236 lines are tests, and the commits follow tasks 5 to 7. The code review accepted it unsplit; the cut, if wanted, is task 5 against tasks 6 and 7.
2. **Test timeout.** PR B raised the suite's limit to 30 s because suites that assess all 300 cases timed out side by side. The code review found it hid slowness; task 10 removed it, and the suite passes at the default limit.
3. **Column headers.** The clinic table's status headers come from `time.assumptions`, so each status word on screen also sits at a payload path.
4. **Counts.** Each `summary` shows the number only; one line above the table says "Each number opens the case ids it counts."
5. **Status labels.** `web/format.ts` gains settled and escalated, each with an icon and a word, and `web/screen.css` their colours.
6. **Refused approval.** A 400 shows a `role="alert"`: "The approval was refused, and nothing changed. Check the role and the basis." The spec did not ask for it; a test covers it. The Basis field keeps what the person typed, so they can correct it. That is deliberate: the page echoes nothing the server sent back, and nothing leaves the page.
7. **After-approval screenshot.** It shows the Approvals section in a 1280 × 1500 viewport, not the whole page: the browser's full-height capture repeated the top of the page partway down. The totals after approval (111 / 129 / 60) are in no screenshot; the tests check them.
8. **Navigation.** The cases screen links to the view, opened with `?view=ops`.

## Spec review

APPROVE WITH CHANGES; seven important findings, all applied:
1. **Why cases are held came from record problems.** `held` now holds reasons taken from the assessment, and `recordProblems` is a second, unranked list (checks 2, 3, 7).
2. **Rules could be approved.** Only awaiting mappings are accepted; P4 is tested refused (recorded decision, check 4).
3. **`awaiting` was ambiguous.** Mappings and rules come from both sources, with a `kind`. Rules show no form. The mapping's cases equal the rerun's `changes` (checks 2, 5, 7).
4. **The date wasn't server-stamped everywhere.** The server dates every record with a Singapore date from a clock passed in. The payload returns the records used, and the screen says a reload clears the approval and no file changes (recorded decision, checks 4, 8). The second endpoint is dropped.
5. **Logging and check 1.**
   - One log line per request.
   - A leaking basis gets the fixed 400.
   - The time measured with logging is 1.1 s.
   - Check 1 pins a sha256 taken at `f47f433`, and tests that edit a booklet use a temporary case directory (recorded decision, checks 1, 4, 5).
6. **The browser would count.** `clinics` and a `count` on every list. The status rule and the illustrative total are tagged on screen. An unconfirmed pair makes a case `needs_review`, so the figures are 81 / 159 / 60 (recorded decision, checks 2, 3, 7).
7. **PR A was two PRs.** It is split into A1 and A2.

## Verification

**PR A1**, run at `f2277d3` by an independent verifier against `main` at `f47f433`, with network denied at the process; no key, no model.

| # | Check | Commands | Output (trimmed) | Pass/Fail |
| --- | --- | --- | --- | --- |
| 2–3 | Every number traces to rows | Scratch script calling `opsPayload` with no approvals and with `alias:MMR-II` approved; an independent recount from `data/generated/` and per-case `assessByCode` runs | Every count equals its list and the recount: 81/159/60 before, 111/129/60 after; exactly the alias's 30 cases change. | Pass |
| 2 | Held reasons | Same | Every held case under at least one reason, read from the assessment. | Pass |
| - | No identity | Payload scanned for every value in the 300 `identity.json` files | No hit. | Pass |
| - | No network, no model | Network denied at the process | No call. | Pass |
| 1 | Full check and CLI parity | `pnpm check`; `cmp` against `main` | 544 tests; byte-identical for hard-01, routine-01, lead-01. | Pass |

After the review fixes, at `14f1e5f`: `pnpm check` exits 0 (546 tests); the pinned 300-case hash still holds.

**PR A2**, run at `f620636` by an independent verifier against `main` at `5cef635`, with a real `pnpm ui` on loopback and `curl`; no key, no model.

| # | Check | Commands | Output (trimmed) | Pass/Fail |
| --- | --- | --- | --- | --- |
| 5 | Rerun | `POST /api/ops` with no approvals, then with `alias:MMR-II` approved | 81/159/60, then 111/129/60; exactly 30 changes `needs_review` to `settled`, each with its clinic; the record dated by the server in Singapore time and marked simulated. | Pass |
| 4 | Refusals | Blank basis, wrong role, unknown item, P4, `possible-same-dose`, a record with its own date, an extra field, a basis with a case's name, malformed JSON, wrong content type, oversized body, foreign Host | Each its fixed status and body; no value echoed. | Pass |
| 5 | Log and isolation | Tree compared before and after; network watched | One identity-free log line per accepted request, none for a refusal (nothing runs); no other file written; loopback only. | Pass |
| - | Timing | Timed requests | About 0.4 s with no approvals, 0.7 s with the mapping. | Pass |
| - | Full check and parity | `pnpm check`; `cmp` against `main`; the case API's three answers | 563 tests; byte-identical; answers unchanged. | Pass |

After the review fixes, at `33e3574`: `pnpm check` exits 0 (568 tests); demo stdout byte-identical to `main`.

**PR B**, run at `92a5eb3` by an independent verifier against `main` at `f1fa66f`, with a real `pnpm ui` on loopback in a real browser at 1280 × 920, keyboard throughout; no key, no model.

| # | Check | Action | Observation (trimmed) | Pass/Fail |
| --- | --- | --- | --- | --- |
| 6–7 | Overview and drill-down | Open the view; open three counts by keyboard; compare with `curl` of `POST /api/ops` | 81/159/60, 20 clinic rows, eight held reasons, seven record-problem categories, the code-read label, each time assumption tagged, illustrative total 5,385 minutes; the three case lists match the API in order. | Pass |
| 8 | Disabled state and keyboard | Role by type-ahead, basis, Tab to Approve, Enter | Disabled until both are given, described by its message; 2 px focus ring; submits with Enter. | Pass |
| 8 | Approval and reload | Approve `alias:MMR-II`; reload | 111/129/60; "Simulated approval", the reload notice and the server's Singapore date; 30 rows matching the response, all Needs review to Settled. Reload restores 81/159/60. | Pass |
| 8 | Refused basis | A basis holding a generated case's name | 400 and the fixed alert; totals unchanged; nothing echoed. The Basis field still holds what the person typed. | Pass (the verifier marked it a fail; the coordinator judges keeping the person's own input correct, since the system shows the name nowhere) |
| - | Contrast (WCAG 2.2 AA) | Computed colours | Chips 6.38–8.18:1, guidance 17.49:1, focus ring 7.32:1 and 6.36:1. | Pass |
| - | Full check and parity | `pnpm check`; `cmp` against `main`; hard-01 answered on the case screen | 581 tests; byte-identical; the case screen reruns. | Pass |

After the review fixes, at `cd572d6`: `pnpm check` exits 0 (581 tests, three runs at the default timeout).

## Code review

**PR A1**, reviewed at `f2277d3`: approve with changes. The reviewer reproduced the pinned hash, found no identity in the payload or the 300 assessments, and confirmed the approval moves exactly the alias's 30 cases.

- A1-F1: `assessByCode` ignored the leak flag, so a leaking case was assessed, not escalated. Fixed in `e8afd42`.
- A1-F2: check 2's wording didn't match the code's deferrals to A2. Fixed in `14f1e5f` (and A2 asserts a held reason for every held case under approval).
- A1-F3: `index.json` visits were cast to dates unchecked and an empty index accepted. Fixed in `943fc3e`.

**PR A2**, reviewed at `f620636`: request changes. Exactly 30 cases change, the other 270 are byte-identical, and every held case keeps a reason.

- A2-F1 (critical): the body reader decoded each chunk separately, so a no-break-space basis split across two chunks passed the blank check and approved the mapping; it also garbled multilingual text. Fixed in `cc329cf` (bytes collected, decoded once, non-UTF-8 refused; the case API shares the fix).
- A2-F2: extra fields at the body root or in the item were accepted. Fixed in `7bcf2ec`.
- A2-F3: the server's date assumed the locale rendered YYYY-MM-DD. Fixed in `33e3574` (built from year, month and day parts).

**PR B**, reviewed at `92a5eb3` with nine mutations in a scratch copy: approve with changes. Form gating, one request at a time, the honesty labels and the screenshots (synthetic; PNG chunks IHDR, IDAT, IEND only) hold.

- B-F1: four mutations (a view-side count of changes, a time term, a status rule in the before/after table) passed lint and tests. Fixed in `e9e8b95` (a distinct-number payload test that fails on all four).
- B-F2: a keyboard approval dropped focus and announced nothing. Fixed in `8f395ce` (focus to the Approvals heading; a polite status message).
- B-F3: a global 30 s test timeout was unneeded. Removed in `feef18b`; the suite passes three times at the default.
- B-F4: deviations unrecorded. Fixed in `cd572d6` (the PR B deviations list; +705 accepted unsplit).
