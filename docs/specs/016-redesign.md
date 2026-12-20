# 016. A modern look for the screens

- **Issue:** none (project owner's request) · **Critical:** no · **Invariants:** 2 (every displayed fact cites its source) · **ADRs:** 0010
- **Approved:** project owner, 2026-12-20: "make it look like a modern shadcn app". Added the same day: show a plan flag's wording once per plan.

## Decisions for the human

1. **Replace the look, keep the product rules.** Approved. Zinc neutrals, one teal accent, soft status chips with drawn icons, an app bar, framed tables; [DESIGN.md](../DESIGN.md) records the new system. Kept: colour never alone, no red, contrast at least 4.5:1, a visible focus ring, 40 px targets, fonts bundled.
2. **Plan flags once per plan.** Approved, with three tests in `web/screen.test.tsx` relaxed (see task 2).

## Outcome and checks

Home, the case screen and the operations view look like a current shadcn/ui product at 1440 and 390 px, with no change in behaviour.

| # | Acceptance check |
| --- | --- |
| 1 | `pnpm typecheck`, `pnpm eslint . --ignore-pattern '.local/**'`, `pnpm format:check` and `VITEST_MAX_WORKERS=3 pnpm test` pass. No assertion is removed or weakened, apart from the three approved in task 2 |
| 2 | Every `data-path`, accessible name, label and test-relied text stays; native fieldset and radios, details/summary and the approver select stay |
| 3 | Each status has its own icon and word; text pairs at least 4.5:1; no red |
| 4 | Real browser at 1440 and 390 px: home, `routine-01`, `hard-01` (before answering, a why-trace open, answered 3 April), `lead-01`, `gen-004`, the operations view (top, and after an approval). No sideways scroll on the page or inside a table |
| 5 | No new package; fonts stay bundled |

## Plan

- **Approach:** retune the theme tokens in `web/app.css`; status `Badge` variants as tint + inset ring, with a lucide icon per status (the label's text glyph stays for screen readers, so the text is unchanged); restyle each screen with utilities; `screen.css` keeps only the rules spec 013's tests read there.
- **Reuse:** shadcn/ui components already in `web/components/ui`, lucide-react, Tailwind. Nothing new.
- **Out of scope:** dark mode, new screens, charts.

## Tasks

| # | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- |
| 1 | Restyle: theme, app bar, home, case screen, question card, operations view, focus ring | A | None: no behaviour change; the existing tests pass unchanged | [x] |
| 2 | A plan flag's wording once, under the plan; a "Flag: R6 v1" marker on each flagged row, linking to it | A | `Unable to find an accessible element with the role "link" and name "Flag: R6 v1"`; `expected 'MMR, MMRVFlag: R6 v1. NCIS: MMRV plan…' to contain 'Flag: R6 v1 If MMRV is chosen, it als…'`; the expectedTables comparison on lead-01 and hard-01 answered 4 March | [x] |

## Verification

| # | Check | Result |
| --- | --- | --- |
| 1 | `pnpm typecheck`: clean. `pnpm eslint . --ignore-pattern '.local/**'`: clean. `pnpm format:check`: all files formatted. `VITEST_MAX_WORKERS=3 pnpm test`: 73 files, 790 tests passed. One earlier full run had `test/demo.test.ts` fail under machine load; it passed alone and on the next full run; no timeout raised | Pass |
| 1 | Test changes: only task 2's three, approved by the project owner (the per-row sentence became a marker plus one note per plan; the note, the marker's link and the dose 2 sentence are asserted) | Pass |
| 2 | The screen, question, trace, limits, nav and operations tests (with `expectEveryFactAtItsPath`) pass unchanged | Pass |
| 3 | Contrast computed for every pair in DESIGN.md: statuses 5.2:1 (`counts`) to 9.5:1 (`escalated`), teal on white 5.5:1, muted text 5.7:1 on `muted`. The failed-approval alert is amber, not red. The project's design detector reports no findings | Pass |
| 4 | Playwright at 1440 and 390 px over the dev server: all screens and states in check 4 captured; a script measured no page or table wider than its box. Keyboard: Tab goes wordmark, nav, first radio; arrow keys pick an answer; the focused tile shows a 2 px teal ring and Confirm a 2 px ring offset from the button; nav, wordmark and Confirm are 40 px tall | Pass |
| 5 | No package added; Inter and JetBrains Mono still come from `@fontsource-variable` | Pass |
