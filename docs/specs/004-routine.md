# 004. Routine case routine-01

- **Issue:** #5 · **Critical:** no · **Invariants:** 1, 2, 7, 9 · **ADRs:** 0001, 0002, 0007, 0008, 0011
- **Approved:**

## Decisions for the human

1. **A month word outside a dose line gives a false `coverage_gap`.** Coverage reads the unmasked lines, so a child named April, May or June trips the month heuristic on the name line (checked against the merged code with routine-01's booklet: `coverage_gap` on `S1-L1`). (a) Coverage reads the masked lines, which code already builds (ADR 0007), so the child's name and ID can't trip it; `2nd of June` and `June the 2nd` stay gaps. (b) No change: routine-01 avoids month words outside dose lines. (c) A month word counts only with a digit on the same line. **Recommend (a):** month names are common first names, the fix is one line, and any other month word still escalates, which is the safe direction. (c) still fires on a name line that also holds the ID.
2. **Other vaccines on the booklet.** A real overseas booklet also lists DTaP, polio and others. Today an unpointed dated line is a `coverage_gap`, and a pointed one is `unsupported`, which splits every plan. (a) routine-01 is the booklet's MMR and varicella page only; other vaccine lines stay out of scope (QUESTIONS.md). (b) Add the other vaccines to the product table with no MMR or varicella antigens, which needs a sourced label per product and its own spec. **Recommend (a):** the MVP covers MMR and varicella, and (b) would add product facts the issue doesn't ask for.
3. **Proving "matches its expected result" without reading `data/expected/`.** (a) A test asserts the CLI's verdicts, plan and absent question directly. `data/expected/routine-01.json` is hand-authored from this spec's expected result, in `hard-01.json`'s shape, and only S5d's harness reads it. (b) Build a small harness now. **Recommend (a):** AGENTS.md forbids reading the file outside the harness, and the harness is S5d's work.

## Outcome and checks

`pnpm cli assess routine-01` shows a two-year-old's mapped doses, which count and what is due, with zero questions and every fact cited.

| # | Acceptance check (command or observable behaviour) |
| --- | --- |
| 1 | **Coverage on masked lines** (decision 1a). With identity `April Tan`, an unpointed `Name: April Tan  ID: T0000002B` line no longer gives `coverage_gap`. An unpointed `MMR Priorix 2nd of June` or `June the 2nd` line still does. |
| 2 | **The case.** `pnpm cli assess routine-01` exits 0 with `kind: "assessed"` and no `question` or `awaitingApproval`. The verdicts are `counts` for measles, mumps and rubella on S1-L3 and S1-L5, and for varicella on S1-L4. The plan is `complete` for measles, mumps and rubella; varicella is `due`, dose 2, earliest 2024-06-14 (R3, 3 months after S1-L4), vaccines `["VAR"]` (MMRV withheld because MMR is complete, QUESTIONS.md), flags `[]`. A test asserts this from the CLI's stdout (decision 3). |
| 3 | **Every fact cited.** The resolver test (`dangling` in `test/invariants/fact-requires-source.test.ts`) finds no unresolved reference in routine-01's assessment. It also requires each verdict to cite its line, product, approved alias and a rule with its version, and each plan its rules. |
| 4 | **Ground truth.** `data/expected/routine-01.json` is `{ case, kind, verdicts }` as in `hard-01.json`, with the seven verdicts of check 2. No test reads it. `hard-01`'s output is byte-identical. |

## Plan

- **Approach:**
  - **Fixture** `data/cases/routine-01/`, all synthetic:
    - `booklet.txt`: `Name: April Tan  ID: T0000002B` / `Immunisation record` / `MMR Priorix 14 Mar 2024` / `Varicella Varivax 14 Mar 2024` / `MMR M-M-R II 20/06/2024`.
    - `identity.json`: `{ "name": "April Tan", "id": "T0000002B" }`.
    - `child.json`: `{ "dob": "2023-03-14", "visit": "2025-03-20" }`. Dose 1 of each vaccine is on the first birthday; MMR dose 2 is 98 days later.
    - A hand-authored recording under the request's hash, which the CLI prints when the recording is missing. It points at lines 3–5, as `hard-01`'s does. All three brands are approved aliases (Priorix, Varivax, M-M-R II), and every date has one reading.
  - **Coverage** (decision 1a): `verify` tests unpointed lines by their masked text.
- **Reuse:** the S1 adapter (booklet, masking, replay, verify) and the spec 003 engine, unchanged apart from coverage's input. No hand-written code beyond that change.
- **New dependencies:** none.
- **Size:** one PR of about 120 lines, excluding the fixture.
- **Out of scope:**
  - Other vaccines on the booklet (decision 2).
  - Full month names other than May (`14 March 2024` is `entry_unreadable` today, which escalates and drops nothing).
  - A date-of-birth line in the booklet (spec 003 reads it from `child.json`).
  - The evaluation harness and its metrics (S5d).

## Tasks

Test-first; tasks in the same group touch disjoint files.

| # | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- |
| 1 | Coverage reads masked lines; a name with a month word passes, `2nd of June` and `June the 2nd` still escalate (`src/decide/verify.ts`, `test/decide/verify.test.ts`) | A | | [ ] |
| 2 | routine-01 fixture, recording and CLI test for check 2 (`data/cases/routine-01/`, `test/routine-01.test.ts`); needs task 1 | B | | [ ] |
| 3 | Resolver over routine-01, requiring the references of check 3; test-only, red by mutation (`test/invariants/fact-requires-source.test.ts`) | C | | [ ] |
| 4 | Hand-authored ground truth (`data/expected/routine-01.json`); no test, reviewed against check 2 | C | — | [ ] |

## Spec review

## Verification

## Code review
