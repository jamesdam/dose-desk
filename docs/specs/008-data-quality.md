# 008. Duplicate proposals, conflicts and the data-quality report

- **Issue:** #9 · **Critical:** no · **Invariants:** 5 (and 1, 3, 8 kept) · **ADRs:** 0001, 0002, 0007, 0011
- **Approved:**

## Where things stand

- **Today only the model proposes a link.** Its final answer names pairs (`possibleDuplicates`). `verify` keeps a pair only if it joins two different verified entries, and `decide` lists it under `proposedLinks`. By spec 005 check 10, a link changes no verdict.
- **Generated cases have no recordings,** so S5a's 300 cases can't reach the model step (spec 007).

**What each injected problem needs** (spec 007, check 5):

| Problem | Engine today | Missing |
| --- | --- | --- |
| Ambiguous date | Two readings; `needs_review` and one question when they decide differently | A report entry |
| Unknown alias | `unsupported`; MMR-II awaits approval | A report entry naming the spelling's approval item, which S5c's rerun uses |
| Duplicate (same date) | The later line settles `does_not_count`, naming the other (spec 003); decision 4 accepts this | A proposed link found by code, and a report entry |
| Conflicting record (another date) | Two separate doses with confident verdicts, such as `counts`, `does_not_count` and dose 2 `due`; under decision 4 the confident plan is a critical error (spec 007, PR B verification) | A proposed link that holds both lines and the plans; a report entry |
| Missing lot | Nothing | A report entry |
| Parent recollection | A lead | A report entry |

## Decisions for the human

1. **How code finds a possible same dose, with no model.** Among a booklet's dose lines:
   - (a) **Duplicate:** two lines whose products share an antigen and whose dates share a reading. **Conflict:** two lines of the same product whose readings are all on different dates, fewer than 28 days apart in every pairing. 28 days is the shortest gap at which a second dose of either vaccine can count (R2, R4).
   - (b) The model's pairs only. They can't run on generated cases, and spec 005 keeps them out of verdicts.
   - (c) Matching lot numbers. Real booklets often lack lots, and the injected conflict carries a different lot.
   - **Recommend (a).** It is deterministic and runs on every case.
   - The window and the same-product test are not NCIS facts, so both are `proposed` with a `QUESTIONS.md` entry.
   - The three demo cases yield no pair, so their output stays byte-identical:
     - `hard-01`'s 3 April reading is 51 days after dose 1;
     - `routine-01`'s two MMR doses are different products, 98 days apart.
2. **Does this slice close the conflict gap?**
   - (a) **Yes.** A conflict pair found by code adds a link dimension, `link:S1-La~S1-Lb`, with two readings:
     - *separate*: today's walk;
     - *one dose*: no rule decides which date is true, so both lines are `undecided`.

     Both lines, and the plans for their antigens, are then `needs_review`, split by the link. This is decision 4, and nothing is merged.
   - (b) Report the pair but leave the verdicts, which keeps the critical error.
   - **Recommend (a):** a link the engine itself proposed should hold the lines it joins.
   - Unchanged in either case:
     - same-date duplicates keep spec 003's handling, which decision 4 accepts;
     - a pair only the model names still changes nothing (spec 005 check 10, ADR 0001: the model points, code decides).
3. **The report's form.**
   - (a) **`pnpm cli quality [<case>] --cases <dir>`** prints JSON from a data-layer function that S5c's precomputation can import. The report needs no model, so it runs on generated cases.
   - (b) A field in each assessment. That needs a model run, which generated cases can't have.
   - (c) A committed report file, which can go stale.
   - **Recommend (a).**
   - The report holds line ids and knowledge keys, never line text, so no identity value can appear in it.
   - Nothing in it is scored against ground truth: that is S5d.

## Outcome and checks

Code flags possible duplicates and conflicts across a case's lines and lists each case's data problems, merging nothing. A conflict no longer gets a confident verdict.

| # | PR | Acceptance check |
| --- | --- | --- |
| 1 | A | **The report.** `pnpm cli quality --cases data/generated` prints one sorted JSON record per case directory, the same bytes each run. A record lists:<br>• `possibleDuplicates` and `possibleConflicts`, as line pairs (decision 1);<br>• `missingLot`: dose lines with no `Lot` label;<br>• `unknownProducts`: lines with no approved alias, with the proposed alias awaiting approval, if any (`alias:MMR-II`);<br>• `twoReadings`: dates that read two ways;<br>• `unreadDates`: date-like text the parser can't read;<br>• `leads`: recollection lines.<br>A dose line is any line after the first that `mayRecordDose` accepts, read without the model. |
| 2 | A | **One test per injected problem type,** on S5a's committed cases read from `data/generated/` (never `data/expected/`), with no model and no network. Each test names fixed case ids, found from the booklet text, and asserts that problem's report entry:<br>• ambiguous date;<br>• unknown alias: MMR-II with its approval item, and a misspelling;<br>• duplicate;<br>• conflicting record;<br>• missing lot;<br>• recollection.<br>Clean cases list nothing. |
| 3 | A | **No identity in the report:** `leaks` (`src/agent/mask.ts`) finds no identity value in any case's record. |
| 4 | B | **The conflict gap is closed** (decision 2). On an S5a conflict case, code points at every dose line, as a stand-in for the model; there are no recordings.<br>• Both linked lines are `needs_review`, split by `link:` only.<br>• The plans for their antigens are `needs_review`.<br>• Every other line and plan is as it would be without the link.<br>On an S5a duplicate case, the link is proposed and every verdict is unchanged. |
| 5 | B | **Invariant 5: no code path merges records.** `test/invariants/no-auto-merge.test.ts` gains a test over every S5a case with a code-found pair. The assessment keeps one entry per dose line and a verdict for both lines of every pair, and lists the pair under `proposedLinks`. Spec 005's model-named pair test still holds byte for byte. |
| 6 | B | **Existing output is unchanged.** CLI stdout for `routine-01`, `hard-01` and `lead-01` is byte-identical to `main`. The screen labels a `link:` dimension ("Possible same dose"), and `web/screen.test.tsx` asserts that label. |
| 7 | A, B | **Ground truth stays out** (invariant 8). The existing scans of `src/`, `web/` and `test/` still pass, and nothing in this slice reads `data/expected/`. |

## Plan

- **Approach:**
  - **`src/data/quality.ts`:**
    - `doseLines(lines)` finds dose lines with `mayRecordDose`;
    - `possibleSameDose(lines)` returns duplicate and conflict pairs, using `aliasesIn` and `writtenDates`;
    - `qualityOf(caseDir)` builds the record from `booklet.txt` and `parent.txt`.
  - **`src/cli.ts`** gains `quality`.
  - **`decide`** joins the code-found pairs with the model's in `proposedLinks`. Each conflict pair becomes a `link:` dimension in `worlds.ts`: in its *one dose* reading, both lines walk as `undecided`, so `assess` and `planFor` already give `needs_review`.
  - **`src/types.ts`** gains the `link:` dimension id and the report type.
- **Reuse:**
  - from the existing code: `mayRecordDose`, `aliasesIn`, `writtenDates`, `dateLikeMatches`, the worlds enumeration, the `undecided` outcome, `sourcesOf` and `leaks`;
  - from the standard library: `node:fs`.
  - No new rule code: the window is one proposed number, read from `QUESTIONS.md`'s entry.
- **Exercising generated cases:** the report reads booklet text with code alone. Engine tests build the model's answer in the test, pointing at every dose line that `doseLines` finds, then call `verify` and `decide`. Nothing reads ground truth.
- **New dependencies:** none.
- **Clinical facts:** decision 1's window and same-product test are `proposed`, with a `QUESTIONS.md` entry.
- **Out of scope:**
  - a person confirming or rejecting a link (a later input, like answers);
  - linking across sources (S2 recollections stay leads);
  - recordings for generated cases;
  - scoring against ground truth (S5d);
  - the operations view (S5c);
  - changing the model's prompt.

**PR split:**
- **PR A, report (checks 1–3, 7):** `quality.ts`, the CLI command and the six per-type tests. About 300 lines. **Demo:** `pnpm cli quality gen-037 --cases data/generated` shows MMR-II awaiting approval.
- **PR B, links in the engine (checks 4–7):** the link dimension, the gap closure, the invariant 5 extension and the screen label. About 300 lines. **Demo:** a conflict case before and after, through the test's code-built pointers.

## Tasks

Test-first; tasks in the same group touch disjoint files.

| # | PR | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- | --- |
| 1 | A | Dose lines and pairs: duplicate and conflict per decision 1, with the demo cases yielding none (`src/data/quality.ts`, `test/data/quality.test.ts`) | A1 | | [ ] |
| 2 | A | The record and the CLI: missing lot, unknown products and approval items, two readings, unread dates, leads; sorted JSON; no identity (`src/data/quality.ts`, `src/cli.ts`, `test/cli-quality.test.ts`) | A1 | | [ ] |
| 3 | A | One test per injected problem type on committed S5a cases (`test/data/injected.test.ts`) | A2 | | [ ] |
| 4 | B | The `link:` dimension: a conflict pair holds both lines and the plans; a duplicate's verdicts are unchanged (`src/decide/worlds.ts`, `src/decide/inputs.ts`, `src/types.ts`, `test/decide/links.test.ts`) | B1 | | [ ] |
| 5 | B | Invariant 5 over every S5a pair; demo-case parity (`test/invariants/no-auto-merge.test.ts`) | B2 | | [ ] |
| 6 | B | The screen labels `link:` (`web/screen.tsx`, `web/screen.test.tsx`) | B2 | | [ ] |

## Spec review

## Verification

## Code review
