# 014. Read ISO and dotted dates

- **Issue:** none (found reading the evaluation) · **Critical:** no · **Invariants:** 3 (never guess) · **ADRs:** 0002
- **Approved:** project owner, 2026-12-20: ISO dates have one reading; dotted dates are read like slashed ones.

## Decisions for the human

1. **Dotted dates (`03.04.2025`).** Options: (a) read like slashed dates, both readings when day and month are both 12 or less; (b) day first, as in most countries that write dots. **(a), approved:** the parser never resolves an order from a convention (ADR 0002); the line's other dates or the nurse settle it.

## Outcome and checks

A booklet that writes its dates as `2025-09-22` or `29.09.2025` is read like one that writes `22/09/2025`, instead of escalating the whole case `entry_unreadable`.

| # | Acceptance check |
| --- | --- |
| 1 | `writtenDates('MMR 2025-02-11')` gives one reading, `2025-02-11`; an impossible ISO date gives none. |
| 2 | `writtenDates('ROR 03.04.2025')` gives both readings; `29.09.2025` gives one; a two-digit year (`11.02.25`) is still not read. |
| 3 | `pnpm eval`: the code-read assessment no longer escalates the 60 cases that use these formats, and critical errors stay 0 in every row. |
| 4 | `pnpm check` passes; `evals/results.md` equals a fresh run. |

## Plan

- **Approach:** two more patterns in `src/data/dates.ts`: ISO `yyyy-mm-dd` (one reading) and dotted `dd.mm.yyyy` (the slashed rule). Callers are unchanged: `verify` already requires one date-like match and one written date per line.
- **Reuse:** `RegExp` and `Date.UTC`, as the existing patterns do.
- **New dependencies:** none.
- **Out of scope:** two-digit years, full month names, dates in other languages' month names.

## Tasks

| # | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- |
| 1 | ISO and dotted dates in `writtenDates`, test-first | A | `expected [] to deeply equal [ { written: '2025-02-11', readings: [ '2025-02-11' ] } ]` and the same for `03.04.2025` | [x] |
| 2 | Re-record the 300 generated cases (the tools return the parsed dates, so the model's requests changed), regenerate `evals/results.md` and `docs/demo.txt`, and update the tests and README that quoted the old counts | A | `pnpm eval`: `No recording for request d92e3120…`; then 16 tests quoting 81/159/60, 974 calls or the old code-reader hash | [x] |

## Verification

| # | Check | Result |
| --- | --- | --- |
| 1, 2 | `test/data/dates.test.ts`: ISO one reading, impossible ISO none, dotted both readings, `29.09.2025` one, `11.02.25` not read | Pass |
| 3 | `pnpm eval`, code-read assessment: settled 81 → 125, escalated 60 → 0, verdicts 1685 of 1685, plans 1200 of 1200, critical errors 0. Full system, small tier, re-recorded once on 2026-12-20 (998 calls, about $0.50 at list price): assessed 295, escalated 5 (all `answer_unreadable`), critical errors 0 | Pass |
| 4 | `pnpm check` steps (lint with the gitignored local folder excluded): 73 files, 783 tests passed; `evals/results.md` equals a fresh run | Pass |

Tests whose expectations encoded the old parser were updated, none weakened: a fixture that must stay unreadable now uses a two-digit year (`11.02.25`, `13.10.26`); the generator test now checks that every true dose date is read in all 300 cases, not only 240. The code-reader test's pinned hash was renewed and renamed, since its baseline commit predates this spec. The operations screenshots were retaken, and two GIFs were added to the README.

## Code review
