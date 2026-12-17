# 007. Seeded synthetic cases and corruption script

- **Issue:** #8 · **Critical:** no · **Invariants:** 8 (and 4, 5, 7, 9 kept) · **ADRs:** 0007, 0008, 0011
- **Approved:** coordinator, delegated by project owner, 2026-12-18. Decisions: 1a (hand-labelled templates), 2a (commit seed-7 output), 3a (about 300), 4–6 as recorded.

## Decisions for the human

1. **Where the ground truth comes from.** If our engine labels the generated cases, the evaluation grades the engine against itself.
   - (a) **Hand-labelled templates.** About 12 small history templates. Each states the ideal outcome per line and antigen, and the plan status per antigen, citing the rule behind each label. Every injection slot states its effect on the whole case. The generator picks templates, slots and wording, copies the labels into `data/expected/` and runs no rule.
   - (b) **The engine labels the uncorrupted case.** It is cheap, but the evaluation becomes circular, and a rule bug becomes ground truth.
   - (c) **A second, independent reference evaluator** written for the generator. It doubles the rule code to review.
   - **Recommend (a):** the labels are as independent as the hand-written `hard-01.json`. The cost is low diversity: 300 cases come from about 12 histories. That fits this dataset's purpose (SPEC.md, Evaluation, dataset b), which is how messy evidence is handled. Rule coverage comes from datasets (a) and (c).
   - **Independence is also a process rule.** No S5a test compares a label with the engine. A label that disagrees with the engine changes only with a `QUESTIONS.md` entry citing the rule.
2. **Committed output.**
   - (a) Commit seed 7's output, with a test that it equals what the seed generates:
     - cases in `data/generated/<case-id>/`, in the existing layout;
     - an `index.json` of case id, clinic and visit;
     - ground truth in `data/expected/generated/<case-id>.json`.
   - (b) Generate the set at evaluation time.
   - **Recommend (a):** reviewers and S5c see the rows a number came from, and the set is small (text, about 1,500 files).
3. **Size.** (a) About 300 cases (SPEC.md). (b) About 50. **Recommend (a):** the generator is a renderer, so 300 cost what 50 do.
4. **A same-date duplicate** (F2). *Decided by the coordinator, delegated by the project owner, 2026-12-18:*
   - The expected file records the pair, the one true dose with its clean outcome, and an accepted set per line: either both lines `needs_review`, or one line with the clean outcome and the other `does_not_count` or `needs_review`.
   - A critical error is counting more doses of an antigen than the true history has, or a confident plan status that differs from the truth.
   - A conflicting clinic record (two dates for one dose) stays `needs_review` on both lines and on the plans for that slot's antigens.
5. **What `index.json` holds** (F4). *Decided by the coordinator, delegated by the project owner, 2026-12-18:* case id, clinic and visit only. A case's date format answers its date question, so format and language are ground truth and go in the expected file.
6. **Three PRs** (F10). *Decided by the coordinator, delegated by the project owner, 2026-12-18:* A1, A2 and B, as below.

## Outcome and checks

`pnpm generate` writes about 300 synthetic overseas-record cases across 20 clinics over one month, the same bytes for the same seed. Each case's injected problem and hand-labelled ideal outcome are held apart in `data/expected/generated/`.

| # | PR | Acceptance check |
| --- | --- | --- |
| 1 | A1 | **Determinism.** Seed 7, generated twice into two temporary directories, gives the same sorted list of relative paths and the same bytes in every file; seed 8 differs. This proves determinism within one process. Check 6, run in CI, is the cross-platform proof. Output never depends on time, `Intl` data, locale or directory order:<br>• labels and month abbreviations come from hand tables;<br>• sorting is by code unit (`sort()` with no comparator), never `localeCompare`;<br>• a hash becomes a number through its first 6 bytes read as an integer, then modulo, with no float involved;<br>• files are UTF-8; JSON is `JSON.stringify` with two spaces, keys in the order the code writes them, and one `\n` at the end. |
| 2 | A1 | **The case layout is the existing one.**<br>• Each case has `booklet.txt`, `child.json { dob, visit }`, `identity.json { name, id }`, and `parent.txt` when it has recollections.<br>• Identity appears only on the booklet's first line, as in `hard-01`, and never in `child.json`, `parent.txt` or `index.json`.<br>• IDs have the NRIC/FIN shape (`T` + 7 digits + a letter, no checksum).<br>• Names are built from invented syllables; every name token has at least 5 letters (F7).<br>• A test over all cases checks that no name token and no ID, squeezed as the leak scan squeezes them (`leaks`, `src/agent/mask.ts`: no case, spaces or punctuation), occurs in the case's text outside line 1. It also checks that no token is an English month name or abbreviation. The generator redraws any name that fails.<br>• Every entry of `index.json` names a case directory, and every directory is listed. |
| 3 | A1 | **20 clinics, one month, about 300 cases.**<br>• Clinics `C01`–`C20` are assigned by a fixed allocation over the case index, 15 cases each, then shuffled by the seeded stream; quotas never rest on luck (F6).<br>• Visits fall within 2026-11-01 to 2026-11-30.<br>• Booklets use English, French, Spanish, Malay and German labels.<br>• Four date formats: `dd/mm/yyyy` (zero-padded) and `d Mon yyyy` with English abbreviations, which the parser reads; `yyyy-mm-dd` and `dd.mm.yyyy`, which it doesn't. A localised month name is never written (F8).<br>• About 80% of cases use the parsed formats, by allocation.<br>• An entry line holds one date and nothing else numeric with separators or of four digits. Lot numbers have the `XX000X` shape, and a clinic stamp carries no year or number (`readEntry` rejects a second date-like token).<br>• **No unrecorded ambiguity** (F1). A test over all cases checks that every numeric date with two readings (`writtenDates`) is a recorded ambiguous-date injection; this covers the second line of a duplicate written in two formats. Every other `dd/mm/yyyy` date has one reading: its day is over 12 or equals the month. The generator picks only from placements a test has shown are safe. |
| 4 | A2 | **Ground truth is hand-labelled, not computed** (decision 1).<br>• Each template label cites a rule id.<br>• **Margin test (F5).** For each free template it enumerates all 30 placements (the visit on each day of November 2026). In every placement, every interval and age on a dose date, and the age on the visit, is at least 7 days clear of each threshold range the labels can depend on. Calendar periods are hand-written day ranges with their source, so the test needs no month arithmetic and imports nothing from the engine:<br>&nbsp;&nbsp;• 28 days (R2, R4; P1 for an MMR and a varicella product on different days; P4's lower bound);<br>&nbsp;&nbsp;• 3 months = 89–92 days (R3, P4's upper bound);<br>&nbsp;&nbsp;• 12 months = 365–366 days (P3, R7);<br>&nbsp;&nbsp;• 15 months = 454–458 days (R5; corrected in PR A2 from 456–458 by enumerating every date of birth 1990–2035 under CDSi arithmetic);<br>&nbsp;&nbsp;• 13 years = 4,748–4,749 days (R3/R4 split, R5);<br>&nbsp;&nbsp;• 18 years = 6,574–6,575 days on the visit (`outside_ncis_ages`).<br>&nbsp;&nbsp;P2's 24–27 day window lies inside the 7-day margin of 28 days, so the margin must not be narrowed.<br>• Templates on a boundary, and every template with an ambiguous-date slot, are pinned to fixed dates (dob, doses and a visit in November 2026). |
| 5 | B | **One outcome-changing injection per case at most** (F3): ambiguous date, unknown alias, duplicate or conflict. Missing lot and parent recollection change no outcome and may be added freely.<br>• Injections are assigned by a fixed allocation over the case index.<br>• Each outcome-changing kind is in at least 30 parsed-format cases. In unparsed-format cases the whole case escalates, so an injection there can't be seen.<br>• At least 10 parsed-format cases write `MMR-II` with no other outcome-changing injection, so S5c's `ops-approve-01` has cases whose status changes on approval.<br>• Each slot's effect states the whole case: every line and antigen and every plan, with line ids as they are after any inserted line.<br>• One test per kind checks the rendered text and the expected record on a fixed case (table below). |
| 6 | B | **Committed output matches the seed.** An evaluation-harness test regenerates seed 7 into a temporary directory. It compares the sorted relative paths, in both directions, and every file's bytes with `data/generated/` and `data/expected/generated/`, so a stale or a missing file fails. This, in CI, is the cross-platform proof of check 1. |
| A1-F1 | A1 | PR A1 review, critical 1: the generator refuses an output holding anything it didn't write (any other file or directory, or a symbolic link in place of `generated/`, `expected/` or `expected/generated/`) before changing it; a rerun over its own output still works (`evals/generate.ts`, `evals/generate.test.ts`) | A1 | `promise resolved "undefined" instead of rejecting`, twice: marker files in `generated/` and `expected/generated/` were deleted, and a symlinked `generated/` was followed. | [x] |
| A1-F2 | A1 | PR A1 review, important 2: the invariant 8 scan also reads path segments (`join('data', 'expected')`, `resolve(root, 'evals', …)`) and covers `test/` except the guards' own probe files; ESLint refuses a literal `import()` of `evals/` or `data/expected/` outside `evals/`. A `test/routine-01.test.ts` comment that named the path is reworded (`test/invariants/no-ground-truth-access.test.ts`, `test/evals-guard.test.ts`, `eslint.config.js`) | A1 | `expected false to be true` for the two segment probes; `expected [] to include 'no-restricted-syntax'` for dynamic imports from `src/`, `test/` and `web/`. The dynamic-import scan probe passed from the start. | [x] |
| A1-F3 | A1 | PR A1 review, important 3: the generator's exception names whole files (`src/types.ts` and the three knowledge tables), so a path that leaves `src/knowledge/` by traversal is refused, and the four generator files may hold no `import()` (`eslint.config.js`, `test/evals-guard.test.ts`) | A1 | `expected [] to include 'no-restricted-imports'` for `../src/knowledge/../decide/verify.ts`; `expected [] to include 'no-restricted-syntax'` for dynamic imports of the engine and of a table. Traversal out of `src/types.ts` was already refused. | [x] |
| A1-F4 | A1 | PR A1 review, important 4: the test's file map keys relative paths with `/` on every platform, normalised before sorting, and reads with native paths (`evals/generate.test.ts`) | A1 | Not reproducible red here: on a POSIX machine `sep` is `/`, so the keys were already right. The fix is checked by reading; check 6 in CI on Linux doesn't exercise it either. | [x] |
| A1-F5 | A1 | PR A1 review, important 5: each generated set is read and then removed in `finally`, also when generation fails; the tests' temporary directories share a per-process prefix that a test checks is empty (`evals/generate.test.ts`) | A1 | `expected [ 'generated-96430-LeCJPO', …(3) ] to deeply equal []`: the three sets of the determinism test and the one read for the layout checks were left behind. | [x] |
| A1-F1b | A1 | PR A1 re-review, finding 1 still open: ownership detection is dropped. The generator deletes and overwrites nothing; it refuses before writing anything when `generated/` or `expected/generated/` under `--out` holds any entry, and its usage line says to remove them first. Absent or empty directories are written (`evals/generate.ts`, `evals/generate.test.ts`) | A1 | `promise resolved "undefined" instead of rejecting`: an unrelated `generated/index.json` was accepted and overwritten; the symbolic-link test failed on the old message. | [x] |
| A1-F2b | A1 | PR A1 re-review, finding 2 note: the scan's exempt fixture path is built with `join`, so it matches what `readdir` lists on a backslash platform too (`test/invariants/no-ground-truth-access.test.ts`) | A1 | Not reproducible red here: on a POSIX machine `join` gives the same string; checked by reading. | [x] |
| A2-F1 | A2 | PR A2 review, important 1: the label values in the expected files are asserted by hand for the first seed-7 case of `mmr-gap-too-short` and of `mmr-soon-after-varicella` (every verdict's status and rules, every plan's status, dose and rules), and each labelled line holds its dose's brand (`evals/generate.test.ts`) | A3 | A test of a correct generator can't start red, so two mutants were run: writing `counts` for every verdict failed both cases, and writing the varicella plan for every antigen failed both. The reviewer also saw the margin test go red on a scratch copy (`360 days near 12 months`, `26 days near 28 days`). | [x] |
| B-F1 | B | PR B review, important 1: MMR-II, the proposed alias of M-M-R II, replaces only an M-M-R II dose, so the outcome once approved reads the product the history records; every approval case is checked; seed 7 regenerated (`evals/inject.ts`, `evals/generate.test.ts`, `data/`) | B2 | `gen-037: expected 'Priorix' to be 'M-M-R II'`: 16 of 30 MMR-II cases replaced a Priorix dose. All 30 now fall on `mmr-complete`'s M-M-R II dose. | [x] |
| B-F2 | B | PR B review, important 2: a duplicate's record states decision 4's joint check per antigen (`jointly`: two reviews, or the clean outcome with rejection or review in either order), beside each line's `accepted` set; five negative pairs are tested absent; the expected-file description and an S5d note say how to score it; seed 7 regenerated (`evals/inject.ts`, `evals/generate.test.ts`, the spec, `data/`) | B2 | `expected [ { kind: 'duplicate', …(2) } ] to deeply equal [ { kind: 'duplicate', …(3) } ]`, and each negative-pair test failed with no `jointly` to search. | [x] |
| B-F3 | B | PR B review, important 3: the file-tree helper reads one file at a time, keeping sorted paths and byte checks (`evals/tree.ts`) | B2 | With soft and hard open-file limits of 1,024, `evals/committed.test.ts` failed: `EMFILE: too many open files, open '…/generated/gen-221/booklet.txt'` (Node on macOS raises the soft limit to the hard one, so both must be set). After the fix, all 81 tests in `evals/` pass under the same limits. | [x] |
| 7 | A1, B | **Ground truth stays out of runtime** (invariant 8).<br>• The generator and its tests live in `evals/`, the evaluation harness, the only code that may write or read `data/expected/`.<br>• ESLint forbids `src/` and `web/` from importing `evals/` or `data/expected/`.<br>• The generator's files (`evals/generate.ts`, `evals/templates.ts`, `evals/inject.ts`, `evals/random.ts`) may import only `src/types.ts` and the knowledge tables. S5d's harness, also in `evals/`, may import the engine (F9).<br>• A probe test, like `test/web-guard.test.ts`, covers both rules.<br>• `test/invariants/no-ground-truth-access.test.ts` extends its string scan to `web/` and to the word `evals/`, because ESLint sees imports, not file reads.<br>• `data/generated/` and `data/expected/generated/` go in `.prettierignore`, and in `.gitattributes` as `-text`, so formatting and line-ending conversion never touch committed bytes (F6).<br>• CLI stdout for `routine-01`, `hard-01` and `lead-01` is unchanged. |

**Injected problems and their hand-stated effects** (check 5):

| Problem | What the text shows | Ideal outcome recorded | Report owned by |
| --- | --- | --- | --- |
| Ambiguous date | A pinned template's slot written `dd/mm/yyyy` with both parts 12 or less | Both readings as dates, each reading's outcome, and whether it lies between birth and the visit. Where the outcomes differ: `needs_review` and one question on that line; otherwise the shared outcome, no question. | Engine today (question); S5d scores it |
| Unknown alias | A slot's brand written `MMR-II` (proposed alias) or an invented misspelling (`Prioriks`, `Varivaks`) | That line `unsupported`, plus every other line and plan the slot names (an unsupported entry can turn later lines and all four plans to `needs_review`). For `MMR-II`, also the clean outcome once `alias:MMR-II` v1 is approved. | Engine today; S5c counts; S5d scores |
| Duplicate entry | The same dose written twice on one date, possibly in two formats | The pair, the one true dose with its clean outcome, and the accepted set per line (decision 4) | S5b |
| Conflicting clinic record | A second clinic's stamp for the same dose on a different date | The pair, the one true dose, and `needs_review` on both lines and the slot's plans (decision 4) | S5b |
| Missing lot number | A line's `Lot XX000X` removed (templates write one on most lines) | No outcome changes; recorded for the data-quality report | S5b |
| Parent recollection | `parent.txt` lines describing a dose | Each line a lead, not a dose (invariant 4); no outcome changes | Engine today; S5b reports |

**An expected file holds:**
- the template id, the case's date format and language;
- the true history (product key and date of each dose given);
- each injection (kind, lines, effect);
- the ideal outcome:
  - a status per line and antigen, or an accepted set where decision 4 gives one;
  - a plan status per antigen;
  - the question line or none;
  - leads and possible same-dose pairs;
  - for a duplicate, the joint check per antigen beside each line's `accepted` set (`jointly`): the two lines are both `needs_review`, or one has the clean outcome and the other `does_not_count` or `needs_review`, in either order. Each line's set alone would pass two counts for one dose. Counting more doses than the history holds, and a confident plan unlike the clean plans (the reference), are scored separately for severity (decision 4);
  - any approval that changes the outcome.

The ideal is what a careful nurse concludes from this evidence. An unparsed format such as `2025-04-03` keeps its true outcome, so a system escalation there counts as needless escalation, not as a critical error. Plan dates are not recorded: deriving them would mean applying the rules, so S5d compares plan statuses only.

**Model recordings: none.** Generated cases have no replay recordings, so `pnpm cli assess` on one stops with a replay miss (invariant 12) and never makes a live call.
- **S5d variant 1** (rules on clean structured records) can run on each expected file's `history` inside the harness, with no model.
- **Variants 2 and 3, and the pipeline runs behind S5c's numbers,** need model pointers. Those slices decide between recording once in `record` mode (needs a key, costs money, and the output must be checked for leaks) and a stand-in.
- **A stand-in that points from the expected file is ruled out:** the agent would read ground truth (invariant 8).
- **Recording is out of scope here.**

## Plan

- **Approach:** `evals/generate.ts --seed <n> --out <dir>`. Clinic, format and injection kind are fixed allocations over the case index. A per-case seeded stream then shuffles the cases and chooses:
  - a template and, for free templates, a safe placement;
  - an invented name and ID;
  - wording and language;
  - for injections, a labelled slot.

  The generator renders the text and writes the case files and the expected file. Every outcome is copied from a template or a slot.
- **Reuse:**
  - **Random stream:** SHA-256 over `seed:case:draw` from `node:crypto`, about 10 lines. It is stdlib, the same bytes on every platform, and each case's draws are independent. fast-check (a dev dependency) was considered and rejected: its sampling isn't promised stable across versions, so an upgrade could rewrite all committed output.
  - **Files and dates:** `node:fs` and whole-day UTC arithmetic with the built-in `Date`. Templates are in days from birth, so the generator never adds months.
- **New dependencies:** none.
- **Clinical facts:** none new.
  - Brands and aliases come from the knowledge base.
  - A booklet's vaccine label in its language (such as French `ROR`) is decoration; the product is always read from the brand.
  - Invented misspellings are noise, not products.
  - Labels cite approved rules, or name the proposed rule that makes a dose `needs_review`.
- **Out of scope:**
  - recordings and any model call;
  - detecting duplicates and conflicts, and the data-quality report (S5b);
  - the operations view (S5c);
  - metrics and variants (S5d);
  - parser changes;
  - generated cases in the UI's case list.

**PR split** (generated data excluded):
- **PR A1, renderer and layout (checks 1–3, 7):**
  - the random stream, the renderer for five languages and four formats, names and IDs, allocations and `index.json`;
  - the guards, `.prettierignore` and `.gitattributes`, and a `generate` script;
  - `evals/**/*.test.ts` added to vitest's include;
  - a placeholder pair of templates, so the renderer has something to render.

  About 380 lines. **Demo:** `pnpm generate --seed 7 --out /tmp/cases` shows clean cases from the placeholder pair.
- **PR A2, templates (check 4):** about 12 templates with per-line labels and rule citations, which replace the placeholders, and the margin test. About 350 lines, most of them labels to read against the rules table. **Demo:** the labels, and the margin test listing each template's closest threshold.
- **PR B, injections and committed set (checks 5–7):** the slot effects, the six injections, the allocation, and the committed seed-7 output with its test. About 380 lines. **Demo:** counts per kind from `data/expected/generated/`, and three cases opened beside their expected files.

## Tasks

Test-first; tasks in the same group touch disjoint files.

| # | PR | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- | --- |
| 1 | A1 | Seeded stream; determinism: same paths and bytes twice, another seed differs (`evals/random.ts`, `evals/generate.test.ts`) | A1 | `evals/generate.test.ts`: Cannot find module './generate.ts' | [x] |
| 2 | A1 | Renderer: layout, identity on line 1 only, names that pass the leak and month tests, 20 clinics and one month by allocation, formats with one date per line and no unrecorded ambiguity, `index.json` (`evals/generate.ts`) | A1 | `evals/generate.test.ts`: TypeError: Cannot read properties of undefined (reading 'split'), as no `booklet.txt` was written | [x] |
| 3 | A1 | Guards: ESLint for `src/`, `web/` and the generator's files, with probes; the ground-truth string scan extended to `web/` and `evals/`; `.prettierignore` and `.gitattributes` (`eslint.config.js`, `test/evals-guard.test.ts`, `test/invariants/no-ground-truth-access.test.ts`) | A2 | `test/evals-guard.test.ts`: expected [] to include 'no-restricted-imports' (7 probes); the string scan: expected 'export const probe = \'evals/generate…' not to contain 'evals/' on a temporary `web/` probe, since removed | [x] |
| 4 | A2 | Templates with hand labels citing rules; the margin test over all 30 placements (`evals/templates.ts`, `evals/templates.test.ts`; the generator copies the labels into each expected file, `evals/generate.ts`, `evals/generate.test.ts`) | A3 | `evals/templates.test.ts`: TypeError: Cannot read properties of undefined (reading 'mmr'), as the placeholders had no labels, and expected 2 to be greater than or equal to 12; `evals/generate.test.ts`: TypeError: Cannot read properties of undefined (reading 'map'), as no expected file had verdicts. The margin test passed on the placeholders from the start. | [x] |
| 5a | B | Ambiguous date, pinned slots only, with both readings and outcomes (`evals/inject.ts`, `evals/inject.test.ts`). No pinned template exists yet (PR A2's templates are all free, in days from birth), so this task adds them, with hand labels for both readings, and decides how the placement loop and margin test treat fixed dates | B1 | `evals/templates.test.ts` failed to load, as `PINNED` didn't exist; `evals/generate.test.ts`: TypeError: Cannot read properties of undefined (reading 'filter'), as no expected file recorded injections, and the first case of each pinned template wasn't found. Tests live in `evals/generate.test.ts` beside the other seed-7 checks, not a separate `evals/inject.test.ts`. | [x] |
| 5b | B | Unknown alias, `MMR-II` and invented spellings, with the whole-case effect and the after-approval outcome | B1 | `evals/generate.test.ts`: expected 0 to be greater than or equal to 30 (unknown aliases) and to 10 (clean MMR-II cases); the first `mmr-complete` case with MMR-II wasn't found. | [x] |
| 5c | B | Duplicate entry, with the accepted set per line (decision 4) | B1 | `evals/generate.test.ts`: expected 0 to be greater than or equal to 30 (duplicates); the first `mmr-dose-1` duplicate wasn't found. | [x] |
| 5d | B | Conflicting clinic record (decision 4) | B1 | `evals/generate.test.ts`: expected 0 to be greater than or equal to 30 (conflicts); the first `mmr-dose-1` conflict wasn't found. | [x] |
| 5e | B | Missing lot number | B1 | `evals/generate.test.ts`: expected +0 to be 100 (cases missing a lot); the first `mmr-dose-1` case missing only a lot wasn't found. Once lots went missing beside other injections, the duplicate test compared its lines without lot numbers, and the fixed-case tests take a case with that injection alone. | [x] |
| 5f | B | Parent recollection | B1 | `evals/generate.test.ts`: expected +0 to be 75 (cases with a recollection); the first `mmr-dose-1` case with only a recollection wasn't found. | [x] |
| 6 | B | Allocation (one outcome-changing injection at most; each kind in 30 or more parsed cases; 10 or more clean `MMR-II` cases); commit seed 7's output and the harness test that it matches (`data/generated/`, `data/expected/generated/`, `evals/committed.test.ts`) | B2 | `evals/committed.test.ts`: ENOENT: no such file or directory, scandir 'data/generated'. The allocation test (one outcome-changing injection at most, none in an unparsed case) passed from the start, since tasks 5a-5f built the allocation; the quota and MMR-II tests went red in 5a-5b. The file-tree helper moved to `evals/tree.ts` for its second use. | [x] |

**For S5d:** score a duplicate pair with its `jointly` statuses per antigen, never with each line's `accepted` set alone; the negative examples are in `evals/generate.test.ts`.

## Spec review

Review of `91c2b86`: REQUEST CHANGES, 3 critical (F1–F3) and 7 important (F4–F10). All ten were accepted as recommended.

- **F1 (critical), ambiguous dates:** slots only in pinned templates, with both readings and outcomes. Every other `dd/mm/yyyy` date has one reading, placements are safe, and a test checks that every two-reading date is a recorded injection (checks 3 and 4).
- **F2 (critical), same-date duplicate:** decision 4, an accepted set per line, a critical error defined by dose count or plan status, and the conflict kept `needs_review`. The `QUESTIONS.md` assumption moved into the decision.
- **F3 (critical), two injections:** at most one outcome-changing injection per case, and slot effects state the whole case with line ids after insertion. Quotas count parsed-format cases only, with 10 or more clean `MMR-II` cases (check 5).
- **F4, format in `index.json`:** decision 5. `index.json` holds case id, clinic and visit; format and language move to the expected file.
- **F5, margin thresholds:** P1, P4, 13 years for R3/R4, and 18 years on the visit are added. Calendar thresholds are hand-written day ranges, so no engine calendar is needed, and P2's window is noted inside the margin (check 4).
- **F6, bytes:** `.prettierignore` and `.gitattributes`, fixed serialisation, hand tables instead of `Intl`, code-unit sort, and hash bytes to an integer. Path lists are compared both ways, quotas are fixed allocations, and check 6 is the cross-platform proof (checks 1, 3, 6 and 7).
- **F7, names:** tokens of 5 letters or more, a test against the leak scan's squeezed match and month words, and a redraw on failure (check 2).
- **F8, formats:** English abbreviations only, one date-like token per entry line, and zero-padded numerics (check 3).
- **F9, the `evals/` lint scope:** the rule applies to the generator's files only, the string scan is extended, and independence is a process rule (decision 1, check 7).
- **F10, size:** three PRs, A1, A2 and B (decision 6), and task 5 is one row per kind.

## Verification

**PR A1**, run at `78b35b8` by an independent verifier against `main` at `a61ba5f`, in temporary copies; no key, no network.

| # | Check | Commands | Output (trimmed) | Pass/Fail |
| --- | --- | --- | --- | --- |
| 1 | Same seed, same bytes | `pnpm generate --seed 7` twice and `--seed 8`; `diff -r`; SHA-256 over sorted file lists | Seed 7 twice: identical, 1,201 files, one manifest hash. Seed 8: 1,196 files differ. | Pass |
| 2 | Layout and identity | Inspection script over all 300 cases of each output | Existing layout; identity on line 1 and in `identity.json` only; `index.json` holds case, clinic and visit. | Pass |
| 2 | Spread | Same | C01–C20: 15 cases each; visits 2026-11-01 to 2026-11-30; five languages, 60 each; four date formats. | Pass |
| 3 | One reading per slash date | Same | 240 slash dates per seed, every one with a single reading. | Pass |
| 7 | No model, no network | CLI on gen-001, 002, 006 and 007 with network denied at the process | `No recording for request`, exit 1, no stdout, zero network calls. | Pass |
| 7 | CLI parity | `cmp` against `main` | Byte-identical for hard-01, routine-01, lead-01. | Pass |
| 7 | Guard | A planted `evals/` import in `src/cli.ts`; `eslint --stdin` probes in `src/`, `web/` and the generator | Lint fails on each. | Pass |
| - | Full check | `pnpm check` | 49 files, 415 tests. | Pass |

After the review fixes, at `3bf1932`: `pnpm check` exits 0 (430 tests). The coordinator reran the generator over a root holding an unrelated `generated/gen-999/parent.txt`: it refused with exit 1, wrote nothing and the file survived; two fresh seed-7 runs were identical (300 cases plus the index).

**PR A2**, run at `9409886` by an independent verifier against `main` at `c9ac6e7`; no key, no network.

| # | Check | Commands | Output (trimmed) | Pass/Fail |
| --- | --- | --- | --- | --- |
| 4 | Labels against the rules, by hand | Each of the 12 templates worked from `src/knowledge/rules.ts` and the policies alone | All 12 agree with the labels and citations. | Pass |
| 4 | Labels against the engine (verification only) | A scratch script outside the repo running the verify and plan functions on 60 November placements | All 60 agree; no label changed. | Pass |
| 4 | Margin | Day ranges checked by calendar arithmetic across the templates' births | Minimum margin 12 days, over the 7 required. | Pass |
| 1 | Same seed, same bytes | Seed 7 twice | Identical; expected files carry per-line, per-antigen verdicts and per-antigen plans. | Pass |
| - | Full check and CLI parity | `pnpm check`; `cmp` against `main` | 456 tests; byte-identical for hard-01, routine-01, lead-01. | Pass |

After the review fix, at `f051c31`: `pnpm check` exits 0 (458 tests).

**PR B**, run at `bafe6b3` by an independent verifier against `main` at `bb74d1a`; no key, no network.

| # | Check | Commands | Output (trimmed) | Pass/Fail |
| --- | --- | --- | --- | --- |
| 6 | Committed equals seed | Seed 7 into a temp dir; `diff -r` both ways; a second run | Identical. | Pass |
| 5 | Counts | Over the 300 expected files (240 parsed) | Ambiguous date 30, unknown alias 60 (30 `MMR-II`), duplicate 30, conflict 30, missing lot 100, recollection 75; at most one outcome-changing kind per case. | Pass |
| 5 | Every two-reading date recorded | Scan of every booklet's numeric dates | 30 two-reading tokens, each a recorded injection on that line with both readings. | Pass |
| 5 | Rendered evidence | Three cases per kind, booklet against expected file | Each problem visible; expected files state the whole case with line ids after insertion. | Pass |
| 5 | Labels against the engine (verification only) | Scratch script on five cases per outcome-changing kind, each ambiguous reading in turn | Ambiguous date, unknown alias and duplicate match (duplicates within decision 4). Conflicts differ in 21 fields: the engine treats both dates as separate doses (for example `counts`, `does_not_count`, dose 2 `due`); the labels follow decision 4. This is the engine gap S5b closes; no label changes. | Pass (labels) |
| 7 | Full check and CLI parity | `pnpm check`; `cmp` against `main` | 478 tests; byte-identical for hard-01, routine-01, lead-01. | Pass |

After the review fixes, at `3ae92a4`, rerun by the coordinator: `pnpm check` exits 0 (484 tests); a fresh seed-7 run equals the committed set; all 30 `MMR-II` booklets are M-M-R II doses; the committed-output test passes under `ulimit -n 1024`.

## Code review

**PR A1**, reviewed at `78b35b8`: request changes.

- F1 (critical): the generator recursively removed its output directories, so a mistaken `--out` deleted unrelated files. A first fix that recognised earlier output still overwrote an unrelated index and deleted an out-of-range case on re-review. Resolved in `19f1d17`: the generator deletes and overwrites nothing and refuses a non-empty output directory.
- F2: a joined-segment read and a dynamic import in a test passed the ground-truth guard. Fixed in `6ed5bb9` (segment scan over `src/`, `web/` and `test/`, dynamic imports refused, both probes as tests); its fixture path made portable in `3bf1932`.
- F3: a traversal import let the generator reach the engine. Fixed in `85cfa0e` (whole-file exceptions, no `import()` in the generator).
- F4: path keys broke on backslash platforms. Fixed in `70c2b02`.
- F5: each test run left four datasets behind. Fixed in `9c5c235`.

Re-review: F2–F5 closed; F1 closed by `19f1d17`, checked by the coordinator as above.

**PR A2**, reviewed at `9409886`: approve with changes. Labels clinically correct (the 454–458 day range for 15 months is right), independence holds, and the margin test fails on a 360-day dose and a 26-day gap; its 30-placement loop adds nothing until PR B pins dates.

- A2-F1: no test checked the label values copied into expected files, so a generator writing `counts` everywhere passed. Fixed in `f051c31` (hand-stated values for two fixed cases; two mutants fail it); task 5a notes that PR B adds the pinned templates with labels for both readings.

**PR B**, reviewed at `bafe6b3`: request changes.

- B-F1: the `MMR-II` spelling sat on Priorix doses in 16 of 30 cases, so approving the alias would name the wrong product. Fixed in `c3ee3cb` (the spelling only on M-M-R II doses, checked across all approval cases).
- B-F2: per-line accepted sets let a duplicate count one dose twice. Fixed in `878f372` (a per-antigen joint check beside the accepted sets, five negative pairs, and a note for S5d).
- B-F3: the committed-output test opened every file at once and failed with `EMFILE` under a 1,024 limit. Fixed in `912287f` (sequential reads).
- Scope cuts in `3ae92a4`. The PR stays over the 400-line guideline (+732 lines excluding data, mostly tests); the coordinator accepted it unsplit.
