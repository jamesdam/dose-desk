# 004. Routine case routine-01

- **Issue:** #5 · **Critical:** no · **Invariants:** 1, 2, 7, 9 · **ADRs:** 0001, 0002, 0007, 0008, 0011
- **Approved:** coordinator, delegated by project owner, 2026-12-18. Decisions: 1b, 2a, 3a.

## Decisions for the human

1. **A month word outside a dose line gives a false `coverage_gap`.** Coverage reads the unmasked lines, so a child named April, May or June trips the month heuristic on the name line (checked against the merged code: `coverage_gap` on `S1-L1`). (a) Coverage reads the masked lines. (b) No change: routine-01's child has no month word in their name, and the false gap stays, escalating safely (QUESTIONS.md). (c) A month word counts only with a digit on the same line. **Settled (b)** after spec review: (a) can drop a dose, because an identity equal to a month (`MMR June the 2nd` with the name `June`) masks the only sign of it; (c) still fires when the ID is on the name line. A narrower fix that exempts only an exact identity-only header is left for later.
2. **Other vaccines on the booklet.** A real overseas booklet also lists DTaP, polio and others. Today an unpointed dated line is a `coverage_gap`, and a pointed one is `unsupported`, which splits every plan. (a) routine-01 is the booklet's MMR and varicella page only; other vaccine lines stay out of scope (QUESTIONS.md). (b) Add the other vaccines to the product table with no MMR or varicella antigens, which needs a sourced label per product and its own spec. **Recommend (a):** the MVP covers MMR and varicella, and (b) would add product facts the issue doesn't ask for.
3. **Proving "matches its expected result" without reading `data/expected/`.** (a) A test asserts the CLI's verdicts, plan and absent question directly. `data/expected/routine-01.json` is hand-authored from this spec's expected result, in `hard-01.json`'s shape, and only S5d's harness reads it. (b) Build a small harness now. **Recommend (a):** AGENTS.md forbids reading the file outside the harness, and the harness is S5d's work.

## Outcome and checks

`pnpm cli assess routine-01` shows a two-year-old's mapped doses, which count and what is due, with zero questions and every fact cited.

| # | Acceptance check (command or observable behaviour) |
| --- | --- |
| 1 | **The case.** `pnpm cli assess routine-01` exits 0 with `kind: "assessed"` and no `question` or `awaitingApproval`. The verdicts are `counts` for measles, mumps and rubella on S1-L3 and S1-L5, and for varicella on S1-L4. The plan is `complete` for measles, mumps and rubella; varicella is `due`, dose 2, earliest 2024-06-14 (R3, 3 months after S1-L4), vaccines `["VAR"]` (MMRV withheld because MMR is complete, QUESTIONS.md), flags `[]`. A test asserts this from the CLI's stdout (decision 3). |
| 2 | **Every fact cited.** The resolver test (`dangling` in `test/invariants/fact-requires-source.test.ts`) finds no unresolved reference in routine-01's assessment. Because a resolvable link can still name the wrong brand, it also asserts each entry against the synthetic booklet: S1-L3 2024-03-14 `alias:Priorix v1` → `Priorix v1`; S1-L4 2024-03-14 `alias:Varivax v1` → `VARIVAX v1`; S1-L5 2024-06-20 `alias:M-M-R II v1` → `M-M-R II v1`. Each verdict's `product` and `alias` equal its entry's. The complete measles, mumps and rubella plans cite lines S1-L3 and S1-L5 and rule R2 v1; the due varicella plan cites S1-L4 and rules R3 v2 and R5 v2. |
| 3 | **Ground truth.** `data/expected/routine-01.json` is `{ case, kind, verdicts }` as in `hard-01.json`, with the seven verdicts of check 1. No test reads it. `hard-01`'s output is byte-identical. |

## Plan

- **Approach:**
  - **Fixture** `data/cases/routine-01/`, all synthetic:
    - `booklet.txt`: `Name: Noah Lim  ID: T0000002B` / `Immunisation record` / `MMR Priorix 14 Mar 2024` / `Varicella Varivax 14 Mar 2024` / `MMR M-M-R II 20/06/2024`.
    - `identity.json`: `{ "name": "Noah Lim", "id": "T0000002B" }`; no month word, so coverage passes unchanged (decision 1b).
    - `child.json`: `{ "dob": "2023-03-14", "visit": "2025-03-20" }`. Dose 1 of each vaccine is on the first birthday; MMR dose 2 is 98 days later.
    - A hand-authored recording under the request's hash, which the CLI prints when the recording is missing. It points at lines 3–5, as `hard-01`'s does. All three brands are approved aliases (Priorix, Varivax, M-M-R II), and every date has one reading.
- **Reuse:** the S1 adapter (booklet, masking, replay, verify) and the spec 003 engine, unchanged. No new source code: the PR is a fixture and tests.
- **New dependencies:** none.
- **Size:** one PR of about 100 lines, excluding the fixture.
- **Out of scope:**
  - Other vaccines on the booklet (decision 2).
  - Any change to coverage, including the identity-only header exemption (decision 1, QUESTIONS.md).
  - Full month names other than May (`14 March 2024` is `entry_unreadable` today, which escalates and drops nothing).
  - A date-of-birth line in the booklet (spec 003 reads it from `child.json`).
  - The evaluation harness and its metrics (S5d).

## Tasks

Test-first; tasks in the same group touch disjoint files.

| # | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- |
| 1 | routine-01 fixture, recording and CLI test for check 1 (`data/cases/routine-01/`, `test/routine-01.test.ts`) | A | Before the case existed: `expected 1 to be +0` (the CLI's exit status; the case directory was missing). | [x] |
| 2 | Resolver over routine-01, with the entry, verdict and plan assertions of check 2; red by mutation, swapping the two MMR brands' alias and product pairs (`test/invariants/fact-requires-source.test.ts`) | B | Test-only; red by mutation. With Priorix and M-M-R II swapped between S1-L3 and S1-L5 in the assessment's entries and verdicts, `dangling` still returned `[]`; the new entry assertion failed: `expected [ { line: 'S1-L3', …(3) }, …(2) ] to deeply equal [ { line: 'S1-L3', …(3) }, …(2) ]`. | [x] |
| 3 | Hand-authored ground truth (`data/expected/routine-01.json`); no test, reviewed against check 1 | B | — | [x] |

## Spec review

- Critical, decision 1a could drop a dose when an identity value equals a month: settled on (b), coverage unchanged and the child renamed; the narrower header exemption is in QUESTIONS.md.
- Important, check 3 accepted a valid citation to the wrong brand: check 2 now asserts each entry's line, reading, alias and product, each verdict against its entry, and each plan's lines and versioned rules; the swapped-brand mutation is task 2's red.

## Verification

Run at `44b493e` by an independent verifier against `main` at `75cf948`.

| # | Check | Commands | Output (trimmed) | Pass/Fail |
| --- | --- | --- | --- | --- |
| 1 | Frozen install and full check | `pnpm install --frozen-lockfile`, then `pnpm check` | Both exited 0; 29 files, 201 tests. | Pass |
| 2 | routine-01, no model call | `node src/cli.ts assess routine-01`, then under `env -i PATH="$PATH"`; `cmp` | Identical; `kind: assessed`, no `question` or `awaitingApproval`. Seven `counts` verdicts (MMR on S1-L3 and S1-L5, varicella on S1-L4); MMR plans `complete`; varicella `due`, dose 2, earliest `2024-06-14`, `["VAR"]`, no flags. | Pass |
| 3 | Citations match the booklet | Compare booklet lines 3–5 with the entries and plan traces | Each entry's date, alias and product match its line; MMR plans cite S1-L3, S1-L5 and R2 v1; varicella cites S1-L4, R3 v2 and R5 v2; no dangling reference. | Pass |
| 4 | Swapped brands are caught | Swap the MMR brands on lines 3 and 5 (and the recording) in scratch; run both tests | The resolver test fails on the entries. | Pass |
| 5 | hard-01 unchanged, no ground-truth read | `cmp` against `origin/main`; `git grep` for `data/expected` in `src` and `test` | Byte-identical; only a comment mentions the path. | Pass |
| 6 | Clinical hand-check | R1–R5 against the NCIS | Dose 1s on the first birthday (R1); S1-L3 and S1-L5 complete MMR (R2); varicella dose 2 three months after S1-L4 (R3 v2), MMRV withheld as MMR is complete. | Pass |

Defects: none.

## Code review

Reviewing `main...44b493e` (tests and fixture only, no source change). Verdict: **APPROVE.** The tests assert behaviour from the CLI's output, the brand-swap mutation is covered, nothing reads `data/expected/`, and the fixture is synthetic. No findings.
