# 019. Trap lines: where code alone is wrong and the model is not

- **Issue:** none (owner request, 2026-12-20) · **Critical:** yes (it measures critical errors) · **Invariants:** 3, 6, 7 · **ADRs:** 0001, 0008
- **Approved:** owner, 2026-12-20 ("ok update all"), with the recommended choice below.

The 300 generated cases have no line that names a vaccine and a date but records no dose, so code that takes every dose-like line as a dose is never wrong on them, and the evaluation can't show what the model adds. Real booklets have such lines: a dose not given, an appointment, an entry made in error.

## Decisions for the human

1. **How to show it.** (a) Three hand-written trap cases scored by the same harness, beside the generated set, the model recorded once; (b) inject trap lines into the generated set and re-record. *Recommend (a):* small, re-records nothing else, and the generated row stays comparable.

## Outcome and checks

`evals/results.md` shows, on three trap booklets, what code alone and the full system return.

| # | Acceptance check |
| --- | --- |
| 1 | Each trap case's expected file counts only the two real doses and plans MMR and varicella dose 2 as due. |
| 2 | On every trap case the code-read assessment makes a critical error; the full system, replayed from its recording, makes none. |
| 3 | `evals/results.md` lists both rows on the trap cases with each case's trap line and outcome, and equals a fresh run. |

## Plan

- **Approach:** cases in `data/traps/`, labels in `data/expected/traps/`, recordings in `data/recordings/small-traps/`. `codeRead` and `fullSystem` take the case and label folders; `trapRows()` scores both rows; `renderResults` adds a Trap lines section.
- **Reuse:** the existing scorer, replay and recording.
- **New dependencies:** none.
- **Out of scope:** settling a trap case by excluding the line (the system hands it to a person); more trap kinds.

## Tasks

| # | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- |
| 1 | Trap cases, labels and one recording | A | not a behaviour change: data | [x] |
| 2 | `trapRows()` scores both rows (check 2) | A | `TypeError: trapRows is not a function` | [x] |
| 3 | Trap lines section in `evals/results.md` (check 3) | A | `AssertionError: expected undefined to be defined` | [x] |

## Spec review

## Verification

| # | Evidence | Result |
| --- | --- | --- |
| 1 | `data/expected/traps/*.json`: the Priorix and VARIVAX doses of 14 Mar 2024 count; MMR and varicella dose 2 due; the trap line has no item. | pass |
| 2 | `evals/results.test.ts`: code alone settles all 3 with 9 critical violations each (27): the trap line counted, MMR complete, 2 doses counted for 1 given. The full system, replayed from 8 recorded calls, makes none: 2 escalated `coverage_gap`, 1 `answer_unreadable`. Its answer left the trap line out in all 3; in the in-error case it also wrote "not counted as a dose for this child". | pass |
| 3 | `evals/results.md` regenerated; the equality test and the section test pass. The leak scan now reaches `data/recordings/small-traps/`. Full suite: 815 passed; `test/demo.test.ts` times out under machine load (load average about 55), as it does on `main`. | pass |

## Code review
