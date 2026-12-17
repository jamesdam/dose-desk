# 006. Case UI for routine-01 and hard-01

- **Issue:** #7 · **Critical:** no · **Invariants:** 2 (and 7, 9, 11, 12 kept) · **ADRs:** 0001, 0002, 0007, 0010, 0011
- **Approved:**

## Decisions for the human

1. **ADR 0010, the UI stack** (Proposed).
   - (a) Accept it as written: Vite, React, Tailwind, shadcn/ui on Radix and self-hosted fonts. That is about ten packages plus copied components.
   - (b) Trim it to Vite and React. Styling is plain CSS, with the DESIGN.md tokens as custom properties. Accessibility comes from native elements: radios in a `fieldset`, `details`/`summary` for the why-trace, and `button`. The font is a system stack. ADR 0010 is amended and accepted in PR A.
   - (c) Replace it with HTML rendered by the Node server and native form posts. There are no runtime packages. Hover and focus highlighting and the live rerun become hand-written, and tests still need a DOM library.
   - **Recommend (b):** "minimal styling" needs no utility framework. The native elements give radio arrow keys, disclosure and focus for free. React keeps the rerun and highlighting as small state.
   - Packages for (b), each pinned exactly to a release more than a day old:
     - runtime: `react` and `react-dom` 19.3.1;
     - dev: `@types/react` 19.3.4 and `@types/react-dom` 19.3.0;
     - dev: `vite` 8.4.4, already installed through `vitest`, now direct for the `ui` script;
     - tests: `happy-dom` 21.0.4, `@testing-library/react` 16.3.3 and `@testing-library/dom` 10.4.2.

     All are MIT and actively maintained, by the React team, DefinitelyTyped, the Vite team, happy-dom and the testing-library org. Vite's built-in JSX transform replaces `@vitejs/plugin-react`, since the demo needs no fast refresh.
   - Alternatives: `jsdom` instead of `happy-dom` (heavier); Preact (smaller, but needs a compatibility layer for testing-library); no testing-library (we would hand-write role queries).
2. **Data path.**
   - (a) A Vite plugin mounts one Node request handler on the dev server, so a single `pnpm ui` serves the screen and the API on localhost. The handler calls `runCase` with `settingsFrom({})`. That is always replay: the script never loads `.env`, there is no model call and no key, and each run is logged as the CLI's are.
   - (b) A separate `node:http` server, with Vite proxying to it: two processes.
   - (c) Assessments pre-generated to JSON for each answer: no rerun at all.
   - **Recommend (a):** one command, and an answer really reruns code after the model step (invariant 12).
3. **What the screen shows of identity** (ADR 0007).
   - (a) The evidence column shows each source's lines exactly as the model saw them, masked, so the name and ID read `[REDACTED]`. The header names the case id only.
   - (b) It shows the original lines.
   - **Recommend (a):** screenshots go in a public PR. Showing identity belongs with login and roles, which are not designed. The line ids, dates and brands are unchanged by masking.

## Outcome and checks

A nurse runs `pnpm ui`, opens routine-01 or hard-01, traces every row to its source and rule, and answers the question (including "I don't know") in the browser. Scenes 1 and 2 are then complete.

| # | PR | Acceptance check |
| --- | --- | --- |
| 1 | A | **Local and replay only.** `POST /api/cases/:id/assess` takes `{ "answers": ["S1-L4=2025-04-03"] }`. It parses each answer with `answerFrom` and rejects a bad one with 400. It returns `{ sources, assessment, knowledge }`:<br>• `sources`: the masked lines of S1 and, when present, S2;<br>• `knowledge`: each `{ id, version }` the assessment names, with its status, citations or silence, and approval.<br>A test drives the handler on `127.0.0.1` (test setup allows loopback only). It asserts the assessment equals the CLI's stdout for the same inputs, one run log per request, a missing recording as an error and not a call, and `leaks(payload, identity)` false for all three demo cases. |
| 2 | A | **Invariant 2.** The DOM is rendered from the routine-01 and hard-01 payloads. Every date on screen is either a reading or earliest date in the assessment, formatted (`3 Apr 2025`), or text inside an evidence line. Every status label is a status the assessment holds for that row. Changing one reading or status in the payload changes exactly that text. An ESLint rule in `web/` bans `Date` outside the one formatter (`Intl.DateTimeFormat`, UTC) and imports from `src/` other than `src/types.ts`, so the browser computes no date, status or rule. |
| 3 | A | **Split screen.** There are three labelled regions: Evidence, Steps and Assessment. The Steps region lists what the assessment holds: entries read, dimensions, and the question. A header strip reads "Draft for a nurse to check. MMR and varicella only. No contraindication screening." Every status shows an icon, a word and its own border (DESIGN.md). |
| 4 | B | **Why-trace.** Expanding a verdict or plan row shows its `because`, in trace order, as chips grouped "From the record" (lines, readings, alias → product → antigens, child fields) and "From the rules" (rules with version and status, answers, approvals). On hard-01 the S1-L4 rows show chips for both S1-L3 and S1-L4. Each reading chip (`4 Mar 2025`, `3 Apr 2025`) links by `aria-describedby` to its R2 v1 result from `alternatives` (Doesn't count, 21 days from L3; Counts, 51 days). |
| 5 | B | **Source spans.** Hovering, focusing or clicking a line chip marks that evidence line (`aria-current`, 2 px brand underline, tint) and scrolls it into view. A row with no line or rule reference renders no chip, and no fact without one is shown. |
| 6 | C | **Question.** hard-01 shows the policy's text and its answers as radios, with "I don't know" last. Confirm reruns through the API and re-renders from the new assessment: 3 April makes S1-L4 count; 4 March makes it not count; "I don't know" keeps `needs_review` and shows "Your answer: I don't know", taken from the input sent. Arrow keys pick an answer and Enter confirms. |
| 7 | C | **Visible limits**, each from the payload: an escalation's reason in plain words with its lines (and an `agent_escalated` reason labelled "Commentary"); leads as "Lead, not a dose" with their S2 line; proposed links as "Possible same dose. A person confirms."; awaiting approval and proposed rules as "Proposed, not yet approved"; unsupported entries as "Not covered" with their policy. Component tests use small typed fixtures. The PR has browser screenshots of routine-01, hard-01 before and after each answer, and lead-01. |

## Plan

- **Approach:** `src/server/api.ts` is one request handler over `runCase`, plus the masked lines and the referenced knowledge items. `vite.config.ts` mounts it, and `web/` holds a React screen that renders only the payload. `web/format.ts` is the one place that turns an ISO date into `3 Apr 2025` and a status into its icon and word. Answers stay as screen state and are sent whole on each rerun.
- **Reuse:** `runCase`, `answerFrom`, `bookletLines`, `recollectionLines`, `mask` and `leaks` from the engine; `Intl.DateTimeFormat`; native form, `details` and `aria-*` behaviour; Vite's dev server middleware. Nothing is hand-written beyond the handler, the components and the CSS.
- **New dependencies:** as decision 1. They are added at the start of PR A once approved, and recorded in QUESTIONS.md.
- **Out of scope:**
  - travel and approval inputs in the UI (S5c);
  - "Send to senior nurse" routing;
  - the "Updated" marker, which would need a diff computed in the browser;
  - the model's narrative, which the assessment doesn't hold;
  - the age in the header, which the assessment doesn't hold;
  - the operations view;
  - Inter and JetBrains Mono files;
  - dark mode, mobile layouts, and a production build or hosting.

## Tasks

Test-first; tasks in the same group touch disjoint files. Each PR is under about 400 changed lines, excluding the lockfile and fixtures, and each can be demoed on its own: A shows routine-01, B its trace, C hard-01's question.

| # | PR | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- | --- |
| 1 | A | Dependencies; ADR 0010 amended; loopback-only `fetch` in test setup; the API handler and the `ui` script (`src/server/api.ts`, `vite.config.ts`, `test/server/api.test.ts`) | A1 | | [ ] |
| 2 | A | Screen shell, formatter and assessment rows; the invariant 2 test; the ESLint guard (`web/`, `eslint.config.js`, `web/screen.test.tsx`) | A2 | | [ ] |
| 3 | B | Why-trace chips and source-span highlighting (`web/trace.tsx`, `web/trace.test.tsx`) | B1 | | [ ] |
| 4 | C | Question card and rerun through the API (`web/question.tsx`, `web/question.test.tsx`) | C1 | | [ ] |
| 5 | C | Limits: escalations, leads, proposed links, awaiting approval, unsupported; screenshots (`web/limits.tsx`, `web/limits.test.tsx`) | C2 | | [ ] |

## Spec review

## Verification

## Code review
