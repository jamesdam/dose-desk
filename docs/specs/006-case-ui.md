# 006. Case UI for routine-01 and hard-01

- **Issue:** #7 · **Critical:** no · **Invariants:** 2 (and 7, 9, 11, 12 kept) · **ADRs:** 0001, 0002, 0007, 0010, 0011
- **Approved:** coordinator, delegated by project owner, 2026-12-18. Decisions: 1b (trim), 2a, 3a.

## Decisions for the human

1. **ADR 0010, the UI stack** (Proposed).
   - (a) Accept it as written: Vite, React, Tailwind, shadcn/ui on Radix and self-hosted fonts. That is about ten packages plus copied components.
   - (b) Trim it to Vite and React. Styling is plain CSS, with the DESIGN.md tokens as custom properties. Accessibility comes from native elements: radios in a `fieldset`, `details`/`summary` for the why-trace, and `button`. The font is a system stack. ADR 0010 is amended and accepted in PR A.
   - (c) Replace it with HTML rendered by the Node server and native form posts. Highlighting and the live rerun become hand-written, and tests still need a DOM library.
   - **Recommend (b):** "minimal styling" needs no utility framework, and native elements give radio arrow keys, disclosure and focus.
   - Packages for (b), each pinned exactly to a release more than a day old, all MIT:
     - runtime: `react` and `react-dom` 19.3.1;
     - dev: `@types/react` 19.3.4 and `@types/react-dom` 19.3.0;
     - dev: `vite` 8.4.4, already installed through `vitest`, now direct;
     - tests: `happy-dom` 21.0.4, `@testing-library/react` 16.3.3 and its required peer `@testing-library/dom` 10.4.2.

     Vite's built-in JSX transform replaces `@vitejs/plugin-react`. Alternatives: `jsdom` (heavier), Preact (needs a compatibility layer), no testing-library (we would hand-write role queries).
2. **Data path.**
   - (a) A Vite plugin mounts one Node request handler on the dev server, so `pnpm ui` serves the screen and the API on `127.0.0.1`. The handler calls `runCase` with `settingsFrom({})`, so it is always replay: no `.env`, no key, no model call, and each run logged.
   - (b) A separate `node:http` server, with Vite proxying to it.
   - (c) Assessments pre-generated to JSON for each answer, with no rerun.
   - **Recommend (a):** one command, and an answer really reruns code after the model step (invariant 12).
3. **What the screen shows of identity** (ADR 0007).
   - (a) The evidence column shows each source's lines masked, as the model saw them. The header names the case id only.
   - (b) It shows the original lines.
   - **Recommend (a):** screenshots go in a public PR, and showing identity belongs with login and roles, which are not designed.

## Outcome and checks

A nurse runs `pnpm ui`, opens routine-01 or hard-01, traces every row to its source and rule, and answers the question (including "I don't know") in the browser. Scenes 1 and 2 are then complete.

| # | PR | Acceptance check |
| --- | --- | --- |
| 1 | A | **Only the API and the web files are served, on loopback.** `vite.config.ts` sets:<br>• `root: 'web'`, `publicDir: false` and `envDir: false`;<br>• `server.host: '127.0.0.1'`, leaving `server.fs.strict` on.<br>One test starts the real dev server from that config on port 0 and asserts:<br>• it is bound to `127.0.0.1`;<br>• `/data/cases/hard-01/identity.json`, `/data/cases/hard-01/booklet.txt`, `/@fs/<repo>/data/cases/hard-01/identity.json`, `/src/agent/model.ts` and `/.env` return no file content;<br>• a foreign `Host` header gets 403. |
| 2 | A | **The API's boundary.** `POST /api/cases/:id/assess` takes `{ "answers": ["S1-L4=2025-04-03"] }` and returns `{ sources, assessment, knowledge }`:<br>• `sources`: the masked lines of S1 and, when present, S2;<br>• `knowledge`: each `{ id, version }` the assessment names, with its status, citations or silence, and approval.<br>It accepts only a case id that is a directory of `data/cases` (otherwise 404, encoded `../` included). It requires `Content-Type: application/json` (otherwise 415).<br>It answers 400, with a fixed body, for a malformed body, an answer `answerFrom` rejects, and `decide`'s input errors: a line that is no entry, a repeated line, a date that is not a reading. Every other failure, a replay miss included, returns 500 with a fixed body and no error text. The handler never passes an error on to Vite, and every response is JSON.<br>Tests drive the handler on `127.0.0.1` (test setup allows loopback `fetch` only). They assert the assessment equals the CLI's stdout for the same inputs, one run log per request, and each status above. |
| 3 | A | **Runtime leak scan on what is served.** On every request the handler scans each source's masked lines joined, and all sources joined, as `run.ts` does. It scans the evidence text only, not code's own words, as `log.ts` does. On a hit it returns no lines for the case, and the screen says "Evidence withheld: an identity value was found." Tests: a fixture whose booklet has a case-variant name (`LEO MARCHETTI`) gets the withheld response; the three demo payloads pass `leaks`. |
| 4 | B, C, D | **Invariant 2.**<br>• Every date-shaped text and every status word on screen is found at a named path of the payload: the assessment, a knowledge item it names, or an evidence line.<br>• A row is one entry line, labelled by its line id, product and readings, with each antigen's status as held. No dose number appears on a verdict row. A plan row may show its `dose`.<br>• The test renders the whole screen. It runs in PRs B, C and D over routine-01, hard-01 unanswered and under each of its three answers, and lead-01.<br>• Mutating any one date or status in the payload changes that text on screen and nothing else.<br>• An ESLint rule in `web/` is a backstop, not the proof: no `Date` or `Temporal` outside the one formatter (`Intl.DateTimeFormat`, UTC), and no import from `src/` but `src/types.ts`. |
| 5 | B | **Split screen and labels.** There are three labelled regions: Evidence, Steps and Assessment. The Steps region lists what the assessment holds: entries read, dimensions and the question. A header strip reads "Draft for a nurse to check. MMR and varicella only. No contraindication screening." Every status the payload can hold has an icon, a word and its own border: DESIGN.md's four, plus the four below, which are added to DESIGN.md in this PR. |
| 6 | C | **Why-trace.** Expanding a verdict or plan row shows its `because` in trace order, as chips grouped "From the record" (lines, readings, alias → product → antigens, child fields) and "From the rules" (rules with version and status, answers, and approvals).<br>An approval chip shows the role, the date and "Simulated approval".<br>Each reading chip shows, as visible text beside it and through `aria-describedby`, its alternative's outcome and interval and all of the row's `because.rules`. On hard-01 the S1-L4 measles row shows `4 Mar 2025`: Doesn't count, 21 days from S1-L3, and `3 Apr 2025`: Counts, 51 days. Its rules are exactly R2 v1. |
| 7 | C | **Source spans.** Expanding a row marks every line in its `because.lines` in the evidence column (`aria-current`, 2 px brand underline, tint) and scrolls the first into view. Hovering or focusing a line chip marks that line. The hard-01 test asserts S1-L3 and S1-L4 are both marked while the S1-L4 row is open. A value with no line or rule reference is not rendered. |
| 8 | D | **Question.** The component test asserts the structure:<br>• one `fieldset` with the policy's text as its legend;<br>• radios sharing a `name`, labelled from `question.answers`, with "I don't know" last;<br>• inside a form whose submit button is Confirm.<br>Confirm reruns through the API and re-renders from the new assessment: 3 April makes S1-L4 count; 4 March makes it not count; "I don't know" keeps `needs_review` and shows "Your answer: I don't know", taken from the input sent. Arrow keys, Enter, tab order, the visible focus ring and the status-token contrast ratios are checked in the real browser and recorded in Verification. |
| 9 | D | **Visible limits**, each from the payload:<br>• an escalation's reason in plain words with its lines, and an `agent_escalated` reason labelled "Commentary";<br>• leads as "Lead, not a dose" with their S2 line;<br>• proposed links as "Possible same dose. A person confirms.";<br>• awaiting approval and proposed rules as "Proposed, not yet approved";<br>• unsupported entries as "Not covered" with their policy.<br>Component tests use small typed fixtures. |
| 10 | A–D | **Screenshots** of what each PR adds (WORKFLOW.md step 7):<br>• A: `curl` output for hard-01 and a refused path;<br>• B: routine-01;<br>• C: hard-01 with the S1-L4 row open;<br>• D: hard-01 under each answer, and lead-01. |

**Labels to approve** (check 5), each with a tint and a contrast ratio recorded in Verification:

| Status | Where held | Label |
| --- | --- | --- |
| `extraneous` | verdict | + Extra dose (neutral, solid border) |
| `due` | plan | → Due (brand teal) |
| `complete` | plan | ✓ Complete (green, as Counts) |
| `undecided` | an alternative's outcomes | · No rule decides (neutral, dotted border) |

## Plan

- **Approach:**
  - `src/server/api.ts` is one request handler. It covers the boundary of checks 2 and 3, `runCase`, the masked lines and the knowledge items the assessment names.
  - `vite.config.ts` mounts it, with the settings of check 1.
  - `web/` holds a React screen that renders only the payload.
  - `web/format.ts` is the one place that turns an ISO date into `3 Apr 2025` and a status into its icon and word.
  - Answers stay as screen state and are sent whole on each rerun.
- **Config:**
  - `vitest.config.ts` includes `web/**/*.test.tsx`, with `happy-dom` as the environment for those files only.
  - `tsconfig.json` includes `web/` and sets `jsx: react-jsx` and the DOM library.
  - Test setup lets `fetch` reach loopback only.
- **Reuse:**
  - from the engine: `runCase`, `answerFrom`, `bookletLines`, `recollectionLines`, `mask` and `leaks`;
  - `Intl.DateTimeFormat`;
  - native form, `fieldset`, `details` and `aria-*` behaviour;
  - Vite's dev server middleware.

  Nothing is hand-written beyond the handler, the components and the CSS.
- **New dependencies:** the eight packages of decision 1, approved. Each is added in the PR that first uses it: `vite` in PR A, the rest in PR B.
- **Out of scope:**
  - travel and approval inputs in the UI (S5c);
  - "Send to senior nurse" routing;
  - the "Updated" marker;
  - dose numbers on verdict rows, and one status per vaccine group (both computed);
  - the model's narrative and the child's age, which the assessment doesn't hold;
  - the `?` shortcut list;
  - the operations view;
  - Inter and JetBrains Mono files;
  - dark mode, mobile layouts, and a production build or hosting.

## Tasks

Test-first; tasks in the same group touch disjoint files. Each PR is under about 400 changed lines, excluding the lockfile and fixtures, and can be demoed on its own: A with `curl`, B shows routine-01, C its trace, D hard-01's question.

| # | PR | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- | --- |
| 1 | A | Dependencies; ADR 0010 amended; loopback-only `fetch` in test setup; the API handler, its boundary and leak scan; `vite.config.ts` and the `ui` script; the dev-server test (`src/server/api.ts`, `vite.config.ts`, `test/server/api.test.ts`, `test/server/dev-server.test.ts`) | A1 | API: `Error: Cannot find module '../../src/server/api.ts'` (whole file). Dev server: `Cannot find package 'vite'`, then, with `vite` installed, `Build failed` (no `vite.config.ts`). With the config but without `server.fs.allow`, the `/@fs/…/identity.json` test fails: Vite's default allow list is the package root, which is the repo. The entry is relative to the root, so it is `'.'` (A-F1). | [x] |
| A-F1 | A | PR A review, important 1: `server.fs.allow` entries resolve against the root, so `['web']` allowed `web/web` and would refuse every module of the screen. Now `['.']`, with a positive check that the resolved list holds `web/`. The case files, `.env` and `src/` stay refused (`vite.config.ts`, `test/server/dev-server.test.ts`) | A1 | `expected [ …(2) ] to include '<repo>/web'`: the list held `<repo>/web/web`. A first try requesting `/@fs/…/web/index.html` passed even with the bug, because Vite serves HTML by its own path, so the test checks the resolved list until PR B has a module to request. | [x] |
| A-F2 | A | PR A verification defect: Vite's own refusals quoted the requested path, the root and the host. The dev server now answers every error status with the fixed body `Not served.`, and the API keeps its fixed JSON. The host check is shown to guard the API path too (`vite.config.ts`, `test/server/dev-server.test.ts`) | A1 | `expected { status: 403, …(1) } to deeply equal { status: 403, body: 'Not served.\n' }` for the foreign host on `/` and on the API, and for the `/@fs/` refusal: each status was already 403, with Vite's body. | [x] |
| A-F3 | A | PR A review note: the request body is read with a 64 KiB bound, and a larger one is refused with 413 and a fixed body, without being kept (`src/server/api.ts`, `test/server/api.test.ts`) | A1 | `expected { status: 200, …(2) } to deeply equal { status: 413, …(2) }`: the 65 KiB body was buffered and the case assessed. | [x] |
| 2 | B | `vitest.config.ts`, `tsconfig.json` and the ESLint guard for `web/`; screen shell, formatter, rows and the eight labels in DESIGN.md; the invariant 2 test (`web/`, `web/screen.test.tsx`) | B1 | `Error: Failed to resolve import "./format.ts" from "web/screen.test.tsx"` (whole file). The dev-server request for `/main.tsx`, which replaces PR A's allow-list check (A-F1): `expected '<!doctype html>…' to contain 'createRoot'` without the module. | [x] |
| B-F1 | B | PR B review, important 1: each plan row shows every flag the engine set, with its id and version and the rule's approved wording, beside the vaccines it offers; a row with no flag shows none (`web/screen.tsx`, `web/screen.test.tsx`) | B1 | `expected 'MMR, MMRV' to contain 'Flag: R6 v1. NCIS: MMRV planned as do…'` for lead-01 and hard-01 answered 4 March. The unflagged routine-01 varicella row passes from the start. | [x] |
| B-F2 | B | PR B review, important 2, and verification defect 1: check 4 no longer trusts the screen's formatter or paths. The eight icon-and-word pairs are asserted exactly. Both tables are derived from the payload by line and antigen (plan doses, vaccines and flags included), with the test's own date formatting. Every shown date and status is changed in turn across all six states: its cell changes as expected, and every other cell, Evidence and Steps stay the same (`web/screen.test.tsx`) | B1 | A test of a correct screen can't start red, so each mutant was run against it. Swapping the Counts and Doesn't count words: 13 failed. Showing the 4 March answer's MMR repeat as 1 Apr 2025 whatever it holds: 3 failed. Measles shown as mumps: 6 failed. Plan dose numbers reversed: 6 failed. The verifier's formatter adding a day to 2024-03-14 only: 2 failed. The old mutation test, over two states and the screen's own paths, is replaced. | [x] |
| B-F3 | B | PR B review, important 3: the `web/` lint rules keep the ground-truth import guard (invariant 8) beside the browser rules, and forbid `Date` and `Temporal` reached through `globalThis`, `window` or `self`. A test lints probe code as a `web/` module, loading no evaluation file (`eslint.config.js`, `test/web-guard.test.ts`) | B1 | Against the old config, 4 of 6 probes failed: a `data/expected` import, `globalThis.Date.now()`, `window.Date.now()` and `globalThis.Temporal` were each accepted. An engine import and a bare `new Date()` were already refused. | [x] |
| B-F4 | B | PR B verification defect 2: every element that takes keyboard focus, the case list's links included, shows DESIGN.md's 2 px brand ring with an offset; the browser shows it (`web/screen.css`, `test/web-focus.test.ts`) | B1 | `expected '/* DESIGN.md tokens. */…' to match /(^|\n):focus-visible \{…/`: the old rule covered `a` and `button` only, with no offset. In the browser, a page driven without document focus matches neither `:focus` nor `:focus-visible`. After a click in the page, Tab to lead-01 gave `outline: solid 2px rgb(15, 95, 107)`. | [x] |
| 3 | C | Why-trace chips and source-span marking; check 4 extended over the traces (`web/trace.tsx`, `web/trace.test.tsx`, `web/screen.test.tsx`) | C1 | `TypeError: Cannot read properties of undefined (reading 'querySelector')` in all five trace tests: no row opened to a trace. Check 4 over the traces can't start red against a correct screen, so five mutants of `web/trace.tsx` were run against it: an outcome of Counts shown as Doesn't count (4 failed), one reading a day late (4), every answer shown as 3 Apr 2025 (3), P5 shown approved (1), the child fields dropped (6). | [x] |
| C-F1 | C | PR C review, important 1: an approval chip shows the submitted record the engine relied on (item and version, role, date, "Simulated approval"), not the item's own sign-off. The payload carries the request's approval records, none from the API until approvals are taken. Check 4 adds hard-01 answered 4 March with a P5 record and changes the record's date in every trace that cites it (`src/types.ts`, `src/server/api.ts`, `web/trace.tsx`, `web/screen.tsx`, `web/trace.test.tsx`, `web/screen.test.tsx`) | C1 | `TypeError: answers is not iterable` while `casePayload` took no records. With the records passed to the engine: `Error: P5 v1 has no approval.`, the screen failing to render, as the review found. A chip showing a fixed date in place of the record's failed check 4 once the fix was in. | [x] |
| C-F2 | C | PR C review, important 2: a typed fixture with a split verdict citing R2 v1 and R7 v1 and a travel line asserts the `Travel: S1-L5` chip and both rules on each reading chip, visible and through `aria-describedby`, in trace order (`web/trace.test.tsx`) | C1 | A test of correct code can't start red, so the review's two surviving mutants were run against it. With travel chips never rendered: `expected [ 'S1-L3', 'S1-L4', …(3) ] to deeply equal [ 'S1-L3', 'S1-L4', …(4) ]`. With a reading listing only the first rule: `expected [ 'S1-L3', 'S1-L4', …(4) ] to deeply equal [ 'S1-L3', 'S1-L4', …(4) ]`, the reading chips reading `Rules: R2 v1`. | [x] |
| 4 | D | Question form and rerun through the API; an open row marks its lines from the payload on screen after a rerun (PR C review note); check 4 extended over the question (`web/question.tsx`, `web/api.ts`, `web/question.test.tsx`, `web/screen.test.tsx`) | D1 | `Unable to find an accessible element with the role "group"` for the structure test, and `Unable to find an accessible element with the role "radio" and name "3 Apr 2025"` (and the other two answers) for the reruns: Steps held the question as text. The open row kept the lines it was opened under: `expected [ 'S1-L3', 'S1-L4' ] to deeply equal [ 'S1-L4' ]`. Check 4 over the question can't start red against a correct form, so four mutants were run: one answer a day late (6 failed), answers reversed (5), a legend that isn't the question (3), every answer sent as 3 April (2). | [x] |
| 5 | D | Limits: escalations, leads, proposed links, awaiting approval, unsupported; a proposed rule in a trace reads "Proposed, not yet approved" unless a submitted record pins it; check 4 derives the limits list (`web/limits.tsx`, `web/limits.test.tsx`, `web/screen.test.tsx`) | D2 | `expected 'AssessmentNot assessed: coverage_gap.…' to contain 'Not assessed: a booklet line that may…'`, the same for `too_many_worlds` and `agent_escalated`; `Unable to find an accessible element with the role "list" and name "Limits of this assessment"`; `expected 'measles→ DueFrom the recordS1-L3S1-L4…' to contain 'P5 v1 Proposed, not yet approved'`. Mutants after green: first lead dropped (2 failed), commentary hidden (1), an unsupported entry's pending alias dropped (1), a pinned rule still called not approved (1), a proposed rule shown bare (2). | [x] |
| D-F1 | D | PR D review, critical: while a rerun is pending the radio group and Confirm are disabled and a second confirmation sends nothing, so an older response can't land last; a failed rerun keeps the assessment and answer last confirmed (`web/screen.tsx`, `web/question.tsx`, `web/question.test.tsx`) | D1 | `expected false to be true`: the fieldset stayed enabled with the 4 March request held. After a refused rerun, `Unable to find an element with the text: Your answer: I don't know`: the screen went back to the first assessment. | [x] |
| D-F2 | D | PR D review, important 2: confirmed answers are kept by line; a new answer replaces only its own line's and every rerun sends the whole set. The form is keyed by the question's dimension, so a new question starts unanswered, and only its own line's "I don't know" is shown back. Tested with a loopback stand-in for the case API serving typed payloads for two ambiguous lines with the same readings (`web/screen.tsx`, `web/question.tsx`, `web/question.test.tsx`) | D1 | `expected [ <input required …(4)></input> ] to deeply equal []`: 3 April stayed checked on the line 5 question. | [x] |
| D-F3 | D | PR D review, important 3: a row settled by an answer shows "Confirmed <date>" beside its readings, from the first verdict on that line whose `because.answers` names it, with that path; an unsettled row shows none. Check 4 derives it and changes it with the answer (`web/screen.tsx`, `web/screen.css`, `web/screen.test.tsx`) | D1 | `expected '4 Mar 2025 or 3 Apr 2025' to be '4 Mar 2025 or 3 Apr 2025 Confirmed 3 …'` and the March equivalent; check 4 failed on the three answered states. Mutants after green: a fixed 3 April shown (6 failed), any line's answer shown on every row (3 failed). | [x] |
| D-F4 | D | PR D review, important 4: `outside_ncis_ages` reads "the child's age at the visit is outside the schedule's range", as the engine checks the visit, not a dose; the escalation tests cover it (`web/limits.tsx`, `web/limits.test.tsx`) | D2 | `expected 'AssessmentNot assessed: a dose falls …' to contain 'Not assessed: the child\'s age at the…'` | [x] |
| D-F5 | D | PR D review, important 5: after each real confirmation the interaction tests run check 4's whole-screen path check against the payload the server returned, and assert the exact answers sent; the stand-in test checks against the payloads it served. The check moves to `test/screen-paths.ts`, shared with `web/screen.test.tsx` (`web/question.test.tsx`) | D1 | The review's mutant, `Answer: 9 Dec 2030` shown only after a successful rerun, passed all 46 web tests before this change; with it, 6 fail: `"9 Dec 2030" has no payload path: expected null not to be null`. | [x] |
| D-F6 | D | PR D re-review, important: every wait on a rerun has the same 3 s allowance, inside the 5 s test budget, and each test's in-flight requests are released and finish before the shared traffic is reset, so a slow response can't fail its own test or log into the next (`web/question.test.tsx`) | D1 | With the April request delayed 1.1 s in a scratch copy, the old file failed 3 tests: `expected <fieldset disabled>…(4)</fieldset> to be null` (the 1 s wait), `expected 3 to be 2` (the late run log landing in the I don't know test), and the failed-rerun test. With the change, under the same delay: 8 of 8 passed in each of 3 runs. | [x] |
| D-F3 | D | PR D review, important 3: a row settled by an answer shows "Confirmed <date>" beside its readings, from the first verdict on that line whose `because.answers` names it, with that path; an unsettled row shows none. Check 4 derives it and changes it with the answer (`web/screen.tsx`, `web/screen.css`, `web/screen.test.tsx`) | D1 | `expected '4 Mar 2025 or 3 Apr 2025' to be '4 Mar 2025 or 3 Apr 2025 Confirmed 3 …'` and the March equivalent; check 4 failed on the three answered states. Mutants after green: a fixed 3 April (2 failed in the line's own test and check 4 per state), any line's answer shown on every row. | [x] |

## Spec review

Review of `7450859`: REQUEST CHANGES, 1 critical and 9 important. All three decisions were accepted as recommended, 1 as (b) with the eight pins.

- 1 (critical): the dev server served the raw case files. Fixed: Vite's root is `web/`, with `publicDir` and `envDir` off and the host `127.0.0.1`. A test through the real dev server proves the files aren't served (check 1).
- 2: masked lines were served unscanned. Fixed: a runtime leak scan on the evidence text, which withholds it on a hit (check 3).
- 3: the API's boundary was loose. Fixed: case ids are validated, errors have fixed bodies with `decide`'s errors as 400, and JSON is required, so a cross-origin post needs a preflight (check 2).
- 4: check 2 couldn't hold. Reworded: payload paths, the whole screen, all demo states, run in PRs B to D; the lint rule is a backstop (check 4).
- 5: computed dose numbers and merged statuses. Fixed: rows defined by line and antigen; four more labels listed for approval (checks 4, 5).
- 6: the R2 link could let the browser pick a rule. Fixed: a reading is described by all the row's rules, as visible text (check 6).
- 7: approvals now show "Simulated approval" (check 6).
- 8: keyboard behaviour is proved by native structure in tests, plus the real browser in Verification, with no new package (check 8).
- 9: expanding a row marks every line it used, and each PR has its own screenshots (checks 7, 10).
- 10: PR A was split into A (API) and B (screen), and the `web/` test and type config is named (task 2).

## Verification

**PR A**, run at `62a8f5b` by an independent verifier against `main` at `b7bad3a`, with a real `pnpm ui` on loopback and `curl`; no key, no other network.

| # | Check | Commands | Output (trimmed) | Pass/Fail |
| --- | --- | --- | --- | --- |
| 0 | Install and full check | `pnpm install --frozen-lockfile`, `pnpm check` | Passed; 41 files, 341 tests. | Pass |
| 1 | Loopback only | `pnpm ui`; `lsof -nP -iTCP:5173 -sTCP:LISTEN` | Only `127.0.0.1`; no listener after shutdown. | Pass |
| 1 | Files not served | `curl --path-as-is` for `identity.json`, `booklet.txt`, `/@fs/…/identity.json`, `/src/run.ts`, `/.env` | No file's contents returned. | Pass |
| 1 | Foreign host | `curl -H 'Host: foreign.invalid'` on `/`, an identity path and the API | 403 for all. | Pass |
| 1 | Refusal body | Inspect the `/@fs` 403 body | Showed absolute filesystem paths. | Fail (fixed in A-F2) |
| 2 | Parity and rerun | POST each demo case; hard-01 with `S1-L4=2025-04-03` | Assessments equal CLI stdout; the answer reruns L4 to `counts`. | Pass |
| 2 | Errors | Unknown and `..%2f` ids, no content type, bad JSON and answers, a replay miss | 404, 415, 400, 500 with fixed JSON bodies. | Pass |
| 2 | Replay only | A `.env` selecting live in the root, then the three demo POSTs | Same output; no network. | Pass |
| 3 | Evidence withheld | A case-variant name in a scratch booklet | 200, `sources: {"withheld": true}`, assessment escalated `identity_leak`. | Pass |
| 3 | Identity scan | Leak check over responses, headers, CLI stdout and logs | No identity value. | Pass |
| - | CLI parity | `cmp` against `main` | Byte-identical for hard-01, routine-01, lead-01. | Pass |

Defects: the refusal body (fixed). After the fixes, at `07ddbfe`: `pnpm check` exits 0 (345 tests); rechecked on a real `pnpm ui`: refusals return `Not served.`, the three cases equal CLI stdout, and an answer reruns.

**PR B**, run at `e0255d9` by an independent verifier against `main` at `910eae6`, driving a real browser on `pnpm ui` (screenshots of routine-01, hard-01 and lead-01).

| # | Check | Commands | Output (trimmed) | Pass/Fail |
| --- | --- | --- | --- | --- |
| 1 | Install and full check | `pnpm install --frozen-lockfile`, `pnpm check` | Passed; 42 files, 357 tests. | Pass |
| 2 | Screens against the API | Browser screenshots of each case; `curl` of each payload | Every date and status on screen matches the payload; three labelled regions, the limits strip, rows by line and antigen. | Pass |
| 3 | Keyboard and focus | Tab through each case and the case list | Focus not visibly indicated on the case list. | Fail (fixed in B-F4) |
| 4 | Console and loopback | Browser console and network capture; `lsof` | No console error; all 33 requests to `127.0.0.1`; listener on loopback only. | Pass |
| 5 | Invariant 2 proof | Scratch mutations: flip a status word; shift every date; shift one date | The first two fail the check; shifting one date passed. | Fail (fixed in B-F2) |
| 6 | CLI parity, red | `cmp` against `main`; the red with the formatter removed | Identical; red recorded. | Pass |

Contrast, text on tint: Counts and Complete 6.49:1, Doesn't count 7.57:1, Needs review 6.38:1, Not covered 8.18:1, Extra dose 9.42:1, Due 6.32:1, No rule decides 7.63:1.

Defects: two (fixed). After the fixes, at `9947502`: `pnpm check` exits 0 (371 tests); every mutant above, and the reviewer's, fails the check; CLI stdout unchanged.

**PR C**, run at `63f8dde` by an independent verifier against `main` at `7b8afab`, in a real browser on `pnpm ui`.

| # | Check | Commands | Output (trimmed) | Pass/Fail |
| --- | --- | --- | --- | --- |
| 1 | Install and full check | `pnpm install --frozen-lockfile`, `pnpm check` | Passed; 45 files, 376 tests. | Pass |
| 2 | hard-01 by keyboard | Click into the page, Tab four times, Enter | S1-L4 measles opens with a visible focus ring; S1-L3 and S1-L4 marked; the readings read "4 Mar 2025: Doesn't count, 21 days from S1-L3. Rules: R2 v1" and "3 Apr 2025: Counts, 51 days from S1-L3. Rules: R2 v1". | Pass |
| 3 | Chips against the payload | Open every row on the three cases; compare with `curl` of the API | 28 rows, no mismatch; closing a row clears its marks. | Pass |
| 4 | Reading descriptions | `aria-describedby` targets and the accessibility tree | Both resolve to the visible description. | Pass |
| 5 | Invariant 2 proof | In scratch, show a reading's outcome wrong | `pnpm check` fails (five tests). | Pass |
| 6 | Console, loopback, parity, red | Browser console and network; `lsof`; `cmp` against `main`; task C1 | No warnings; 85 requests, all to `127.0.0.1`; CLI stdout identical; red reproduced. | Pass |

Defects: none. After the review fixes, at `0482a81`: `pnpm check` exits 0 (379 tests); CLI stdout unchanged.

**PR D**, run at `d7da89e` by an independent verifier against `main` at `31cc96b`, in a real browser on `pnpm ui`, keyboard only for the answers.

| # | Check | Commands | Output (trimmed) | Pass/Fail |
| --- | --- | --- | --- | --- |
| 1 | Install and full check | `pnpm install --frozen-lockfile`, `pnpm check` | Passed; 47 files, 390 tests. | Pass |
| 8 | Keyboard | Tab into the question, arrow keys, Tab to Confirm, Enter | The question is the legend; Tab enters the group, arrows move and select and wrap to "I don't know"; Confirm takes focus with the 2 px ring. | Pass |
| 8, 10 | Each answer | Answer 3 April, 4 March, "I don't know" (reloading between); compare with `curl` of the same answer | 20, 27 and 31 visible fields agree with the payload; open rows keep and update their marks. | Pass |
| 8, 9 | Contrast | Computed colours | Legend and labels 17.49:1, Confirm 7.32:1, focus ring 7.32:1, limits 7.63:1; statuses 6.32–9.42:1. | Pass |
| 9 | Limits | lead-01; scratch cases with a coverage gap, an agent escalation, an unsupported line awaiting an alias, a proposed pair | "Lead, not a dose"; "Not assessed: a booklet line that may hold a dose was not read. Lines: S1-L4."; commentary shown apart; "Not covered" with its policy and "alias:MMR-II v1: Proposed, not yet approved"; "Possible same dose. A person confirms." | Pass |
| 8 | Replay, logs, failure | Request capture and run logs; a rerun with the recording removed | 19 requests, 19 logs, all replay; the failure shows "The answer could not be assessed. Ask for the run log." with no value or path. | Pass |
| 4 | Invariant 2 proof | In scratch, show the 3 April option as 4 April | `pnpm check` fails (six tests). | Pass |

Defects: none. After the review fixes, at `b9517a3`: `pnpm check` exits 0 (398 tests); the answer screenshots recaptured by keyboard; CLI stdout unchanged.

## Code review

**PR A**, reviewing `6b6c30f..62a8f5b`. Verdict: **APPROVE WITH CHANGES → fixed.** No critical finding; one important.

- Important, `server.fs.allow: ['web']` resolved to `web/web`, so every module in `web/` would be refused (PR B's screen blank, inviting someone to drop the allow list): now `['.']`, with a test on the resolved list (A-F1).
- Verifier, Vite's refusal page showed absolute paths: every error-status response from the dev server carries the fixed body `Not served.` (A-F2).
- Notes taken: a foreign-host test on the API path; a 64 KiB request body limit, refused with 413 (A-F3).

Accepted: each UI package arrives in the PR that first uses it (only `vite` here); the spec 005 network-block test now probes non-loopback addresses, since loopback is allowed; withheld evidence is `{ withheld: true }`; a policy is cited by its source text.

**PR B**, reviewing `main...e0255d9`. Verdict: **REQUEST CHANGES → fixed**, approved at `9947502` on re-review (all five mutants caught). Three important findings.

- The plan dropped flags beside the vaccine options (R6 on MMRV in lead-01 and hard-01 answered 4 March): each flag shows with its id, version and approved wording (B-F1).
- Check 4 accepted wrong facts (swapped status words, a fixed repeat date, reversed dose numbers, a mislabelled antigen; and the verifier's one-date shift): the test derives expected rows from the payload with its own date formatting, asserts the eight icon-and-word pairs literally, and mutates each date and status alone across all six states (B-F2).
- The browser lint block replaced the ground-truth import guard, and `globalThis.Date` slipped past: both restored and refused, probed without loading evaluation files (B-F3).
- Verifier, invisible focus: a `:focus-visible` ring from the tokens (B-F4).

Accepted: payload types in `src/types.ts` and `casePayload` exported for in-process tests; plan fields shown by presence; reason codes shown plainly until PR D; 800 lines, mostly CSS and the strengthened test.

**PR C**, reviewing `main...63f8dde` with 17 mutants. Verdict: **APPROVE WITH CHANGES → fixed.** No critical finding; two important.

- The approval chip read the knowledge item's own sign-off and threw on every approval the engine can name (reproduced with a P5 record on hard-01 answered 4 March): the payload carries the submitted approval records (empty through the API for now) and each chip is built from its record, tested through a real engine run (C-F1).
- The travel chip and "all of the row's rules" on a reading chip had no test that could fail: a typed fixture citing R2 and R7 with a travel line makes both mutants fail (C-F2).

Accepted: the trace sits inside the status cell; reading chips only on rows in review (a decided verdict shows its date through line and answer chips); plan rows show lines, child and rules; a cited rule missing from the knowledge items throws. Carried to PR D: marks must follow the current payload after a rerun.

**PR D**, reviewing `main...d7da89e`. Verdict: **REQUEST CHANGES → fixed**, then approve with changes on re-review, fixed. One critical and four important findings, then one important.

- Critical, an older response reversed a confirmed verdict (March held, April confirmed, March released): one rerun at a time, the form disabled while pending, repeat submissions ignored, the last good payload kept on failure (D-F1).
- Answers could cross questions: confirmed answers are kept by line, every rerun sends the full set, the form is keyed by its dimension (D-F2).
- A settled row left the deciding date ambiguous: "Confirmed <date>" beside its readings, from the verdict's own `because.answers` (D-F3).
- The age escalation blamed a dose: it now says the child's age at the visit is outside the schedule's range (D-F4).
- The invariant check missed a fact added after a rerun: the whole-screen path check runs after each real confirmation against the returned payload (D-F5).
- Re-review, a slow response could fail its own test and leak a log into the next: one 3 s allowance for request-dependent waits, and every in-flight handler finishes before the next test (D-F6; proved with a 1.1 s delay).

Accepted: the "Updated" marker in DESIGN.md is not built (not required by this spec); a date answer settles the question, so the form goes.
