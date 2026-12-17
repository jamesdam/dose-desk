# 008. Duplicate proposals, conflicts and the data-quality report

- **Issue:** #9 · **Critical:** no · **Invariants:** 5 (and 1, 2, 3, 8 kept) · **ADRs:** 0001, 0002, 0007, 0011
- **Approved:** coordinator, delegated by project owner, 2026-12-18. Decisions: 1a (second recorder), 2a (close the gap without merging), 3 as recorded, 4a (CLI report over a data-layer function).

## Where things stand

- **Today only the model proposes a link.** Its final answer names pairs (`possibleDuplicates`). `verify` keeps a pair only if it joins two different verified entries, and `decide` lists it under `proposedLinks`. By spec 005 check 10, a link changes no verdict.
- **The query tool has its own definition.** `findPossibleDuplicates` (`src/agent/tools.ts`) pairs lines with the *same* antigens and a shared date reading.
- **Generated cases have no recordings,** so S5a's 300 cases can't reach the model step (spec 007).

**What each injected problem needs** (spec 007, check 5):

| Problem | Engine today | Missing |
| --- | --- | --- |
| Ambiguous date | Two readings; `needs_review` and one question when they decide differently | A report entry |
| Unknown alias | `unsupported`; MMR-II awaits approval | A report entry naming the spelling's approval item, which S5c's rerun uses |
| Duplicate (same date) | The later line settles `does_not_count`, naming the other (spec 003); decision 4 accepts this | A proposed link found by code, and a report entry |
| Conflicting record (another date, a clinic stamp on one line) | Two separate doses with confident verdicts, such as `counts`, `does_not_count` and dose 2 `due`; under decision 4 the confident plan is a critical error (spec 007, PR B verification) | A proposed link that holds both lines and the plans; a report entry |
| Missing lot | Nothing | A report entry |
| Parent recollection | A lead | A report entry |

## Decisions for the human

1. **How code finds a possible same dose, with no model.** Among a booklet's dose entries:
   - **Duplicate:** two entries whose products share an antigen and whose dates share a reading.
   - **Conflict**, one of:
     - (a) **Same product, different dates fewer than 28 days apart in every pairing of readings, written by different recorders:** a clinic stamp (text in parentheses at the end of the line) on one line and not the other, or two different stamps. A history written by one recorder keeps R2 (or R4).
     - (b) The same, without the recorder test.
     - (c) The model's pairs only. They can't run on generated cases, and spec 005 keeps them out of verdicts.
     - (d) Matching lot numbers. Real booklets often lack lots, and the injected conflict carries a different lot.
   - **Decided (a)** (coordinator, for the project owner).
     - **Why not (b).** A second dose given too early with the same brand is exactly that shape, and R2 (approved) already rejects it. `hard-01` is spared only by "in every pairing", since its 3 April reading is 51 days away. Answered as 4 March, or written `04 Mar 2025`, it would be held at `needs_review` on both lines and both MMR plans, with no question and no way out in this slice. S5a hides this only because `mmr-gap-too-short` writes two brands.
     - **Cost of (a) in needless escalations: none on S5a.** A check over the 300 committed booklets found all 30 injected conflicts, each with a stamp on one line only, and no other pair. Its cost is the other way: a dose written twice by one recorder is not held, and is judged by R2 as today.
   - **Amended in PR C (coordinator, for the project owner): a pair is held in the world's dates, not in every pairing.** The invariant 3 property found that "in every pairing" let an answer create a pair the unanswered assessment never weighed: Varivax on 15 January 2033 stamped North Clinic, and Varivax on 15/01 or 16/01/2033 unstamped, is a duplicate unanswered and a conflict answered 16 January, so a settled verdict changed. A conflict pair now needs *some* pairing of readings on different dates under 28 days apart. Its link dimension is live only in the worlds whose date pins make it a conflict, so no answer can unsettle a verdict. A stamped `hard-01` is held only in its 4 March world: the date question is asked, and answering 3 April settles it. The report, which reads dates as written, lists a pair when some reading conflicts. The demo cases and the 300 S5a assessments are unchanged.
   - **What an answered date does.** The detector reads each entry's readings after answers, as the walk does. An answer that puts a two-recorder pair under 28 days apart makes it a conflict. One that puts it at 28 days or more removes the pair. One that puts both on the same day makes it a duplicate.
   - **One predicate.** The engine's detector, over entries after approvals and answers, is the single definition. The query tool calls the same predicate, so its "same antigens" test is replaced by "share an antigen". An MMR line and an MMRV line on one day are then a pair everywhere.
   - **Knowledge.** The window, the same-product test and the recorder test are not NCIS facts. They are one policy, `possible-same-dose` v1, in `src/knowledge/policies.ts`, with its source note and a `QUESTIONS.md` entry. A policy escalates and can't decide a verdict, which is what the link does. Held verdicts, plans and the report cite its key.
   - The three demo cases yield no pair, so their output stays byte-identical. None has a stamp, and `routine-01`'s two MMR doses are different products, 98 days apart.
2. **Does this slice close the conflict gap?**
   - (a) **Yes.** A conflict pair adds a link dimension, `link:S1-La~S1-Lb`, with two readings:
     - *separate*: today's walk;
     - *one dose*: the series forks into exactly two states, one dose counted at line a's date or one at line b's, never both and never neither. Both lines are `undecided`, citing `possible-same-dose`.
   - A later dose is judged in both states. If they agree, it takes that outcome with its own rules. If they disagree, it is `undecided`, citing `possible-same-dose` and the link, never P4, which only settles a varicella dose under 13.
   - A plan with an undecided step is `needs_review`. Its `because.lines` lists both linked lines, never the dimension id.
   - (b) Report the pair but leave the verdicts, which keeps the critical error.
   - **Recommend (a):** a link the engine itself proposed should hold the lines it joins. Nothing is merged.
   - Unchanged in either case: same-date duplicates keep spec 003's handling, which decision 4 accepts, and add no dimension.
3. **Spec 005 check 10 and the C-F4 test are superseded.**
   - Check 10's "a pair counts only when the final JSON names it" no longer holds: `proposedLinks` joins the model's verified pairs and the detector's pairs.
   - The C-F4 test (`test/invariants/no-auto-merge.test.ts`) asserts no `proposedLinks` for Priorix and M-M-R II on 11 Feb, which the detector now finds.
   - **Replacement assertion:** with the same booklet, the run that called `findPossibleDuplicates` prints the same bytes as the run that didn't. The pair is listed under `proposedLinks` in both, from the engine's detector. So the tool's output still never reaches the assessment.
   - No other invariant test changes.
4. **The report's form.**
   - (a) **`pnpm cli quality [<case>] --cases <dir>`** prints JSON from a data-layer function that S5c's precomputation can import. The report needs no model, so it runs on generated cases.
   - (b) A field in each assessment. That needs a model run, which generated cases can't have.
   - (c) A committed report file, which can go stale.
   - **Recommend (a).**
   - The report holds line ids and knowledge keys, never line text, so no identity value can appear in it.
   - It describes the booklet as written: entries with no approvals and no answers.
   - Nothing in it is scored against ground truth: that is S5d.
5. **The invariant 3 property beside links** (PR C, decided by the coordinator for the project owner). With no input to settle a link in this slice, the property "once every date is pinned and every item approved, nothing splits" narrows to "anything still `needs_review` is split by `link:` dimensions only". Histories with no pair keep the full assertion. A person confirming a link, a later input, restores it (`QUESTIONS.md`, settling a link).

## Outcome and checks

Code flags possible duplicates and conflicts across a case's lines and lists each case's data problems, merging nothing. A conflict no longer gets a confident verdict.

| # | PR | Acceptance check |
| --- | --- | --- |
| 1 | A | **The report.** `pnpm cli quality --cases data/generated` prints one sorted JSON record per case directory, the same bytes each run. A record lists:<br>• `possibleDuplicates` and `possibleConflicts`, as line pairs citing `possible-same-dose` (decision 1);<br>• `missingLot`: dose lines with no `Lot` label;<br>• `unknownProducts`: lines with no approved alias, with the proposed alias awaiting approval, if any (`alias:MMR-II`);<br>• `twoReadings`: dates that read two ways;<br>• `unreadDates`: date-like text the parser can't read;<br>• `leads`: recollection lines.<br>A dose line is any line after the first that `mayRecordDose` accepts. |
| 2 | A | **One test per injected problem type,** on S5a's committed cases read from `data/generated/` (never `data/expected/`), with no model and no network. Each test names fixed case ids, found from the booklet text, and asserts that problem's report entry:<br>• ambiguous date;<br>• unknown alias: MMR-II with its approval item, and a misspelling;<br>• duplicate;<br>• conflicting record;<br>• missing lot;<br>• recollection.<br>A clean case in a parsed format lists nothing. |
| 3 | A | **No identity in the report:** `leaks` (`src/agent/mask.ts`) finds no identity value in any case's record. |
| 4 | A | **One predicate, and R2 kept** (decision 1).<br>• The query tool returns the detector's duplicate pairs, and an MMR entry and a four-antigen entry on one day are a pair (built in the test, since no MMRV product is mapped in the knowledge tables; amended by the coordinator after PR A's verification).<br>• A same-brand history 15 days apart with no stamp yields no pair.<br>• `hard-01` with line 4 answered 4 March yields no pair.<br>• A two-recorder pair under 28 days apart is a conflict, and is removed by an answer that puts it 28 days or more apart. |
| 5 | B | **One dose, two states** (decision 2), on hand-built cases with a two-recorder MMR pair 14 days apart:<br>• both lines `undecided` in the *one dose* world, so `needs_review` with `link:` in `splitBy`;<br>• a later dose that counts in both states `counts`, citing R2 only;<br>• a later dose that counts from line a but not from line b is `needs_review`, citing `possible-same-dose`, with no P4;<br>• the plan's `because.lines` holds both line ids and no `~`.<br>Plus the two R2 tests through `decide`: the 15-day one-recorder history and `hard-01` answered 4 March keep line 4 `does_not_count` (R2), with no link. |
| 6 | C | **The conflict gap is closed** on all 30 S5a conflict cases (code points at every dose line, as a stand-in for the model; there are no recordings). Fixed ids: `gen-050` (MMR) and `gen-017` (varicella under 13).<br>• Both linked lines and the pair's antigen plan are `needs_review`, with `link:` among `splitBy` (with `rule:P4` too for varicella under 13), citing `possible-same-dose`.<br>• The other vaccine's plan keeps its status, dose, date and lines. MMRV is not offered while the pair's plan is held, and R6's consent flag goes with it (`QUESTIONS.md`, MMRV when one antigen's dose isn't due). Where P1 would reject that vaccine's dose from only one line of the pair, the dose and its plan are held by the link too (task 13).<br>• No `question` is present.<br>On every S5a duplicate case, the link is proposed and every verdict is unchanged. |
| 7 | C | **Invariant 5: no code path merges records.** `test/invariants/no-auto-merge.test.ts` gains a test over every S5a case with a code-found pair. The assessment keeps one entry per dose line and a verdict for both lines of every pair, and lists the pair under `proposedLinks`. The C-F4 test is replaced as decision 3 says. Spec 005's model-named pair test still holds byte for byte. |
| 8 | C | **Existing output is unchanged.** CLI stdout for `routine-01`, `hard-01` and `lead-01` is byte-identical to `main`. The screen labels a `link:` dimension ("Possible same dose"), and `web/screen.test.tsx` asserts that label. |
| 9 | A, B, C | **Ground truth stays out** (invariant 8). The existing scans of `src/`, `web/` and `test/` still pass, and nothing in this slice reads `data/expected/`. |

## Plan

- **Approach:**
  - **`src/knowledge/policies.ts`** gains `possible-same-dose` v1: trigger `possible same dose`, a 28-day window, and its source note (proposed; `QUESTIONS.md`, 2026-12-18; 28 days is R2's and R4's minimum).
  - **`src/decide/verify.ts`:** `readEntry` is exported and reads a line's stamp into the entry's `recorder`.
  - **`src/decide/links.ts`:** `possibleSameDose(entries)` returns duplicate and conflict pairs per decision 1.
  - **`src/agent/tools.ts`:** `findPossibleDuplicates` reads the given lines with `readEntry` and returns the detector's duplicates.
  - **`src/data/quality.ts`:** `qualityOf(caseDir)` reads dose lines with `mayRecordDose` and `readEntry`, calls `possibleSameDose`, and builds the record from `booklet.txt` and `parent.txt`. **`src/cli.ts`** gains `quality`.
  - **`src/decide/assess.ts`:** after approvals and answers, `assess` calls `possibleSameDose`. `dimensionsOf` adds one `link:` dimension per conflict pair. `walk` forks the series as decision 2 says, and records the cause of a fork so a disagreeing later dose cites the policy, not P4.
  - **`src/decide/plan.ts`:** `because.lines` reads both line ids from a `link:` id.
  - **`src/decide/inputs.ts`** (PR C, task 7): `decide` joins the detector's pairs with the model's in `proposedLinks`.
  - **`src/types.ts`:** the `link:` dimension id, `recorder` on an entry, and the report type.
- **Reuse:** `mayRecordDose`, `readEntry`, `aliasesIn`, `writtenDates`, `dateLikeMatches`, the worlds enumeration, the `undecided` outcome, `sourcesOf`, `leaks`, and `node:fs`.
- **Exercising generated cases:** the report reads booklet text with code alone. Engine tests build the model's answer in the test, pointing at every dose line, then call `verify` and `decide`. Nothing reads ground truth.
- **New dependencies:** none.
- **Clinical facts:** decision 1's window, same-product test and recorder test are `proposed`, in `possible-same-dose` and `QUESTIONS.md`.
- **Out of scope:**
  - a person confirming or rejecting a link (a later input, like answers);
  - linking across sources (S2 recollections stay leads);
  - recordings for generated cases;
  - scoring against ground truth (S5d);
  - the operations view (S5c);
  - changing the model's prompt.
  - pairing an unsupported entry before its alias is approved (`QUESTIONS.md`, an unsupported entry's stamp). Counterexample: Priorix on 15 Jul 2020, an unmapped product on 15 Jul 2020 stamped North Clinic, Priorix on 3 Aug 2020: line 3 is `does_not_count` (R2) until line 2 reads as Priorix, then `needs_review` under the link.

**PR split:**
- **PR A, the detector and the report (checks 1–4, 9):** the policy, `recorder`, `links.ts`, the tool, `quality.ts`, the CLI command and the per-type tests. About 350 lines. **Demo:** `pnpm cli quality gen-037 --cases data/generated` shows MMR-II awaiting approval.
- **PR B, links in the engine (checks 5, 9):** the link dimension, the walk's fork and its citation, the plan's lines, and the hand-built tests. About 250 lines.
- **PR C, generated cases and invariants (checks 6–9):** the `proposedLinks` join, the invariant test taught the policy and links, the 30-case check, the invariant 5 extension, the C-F4 replacement, demo parity and the screen label. About 200 lines. **Demo:** a conflict case before and after, through the test's code-built pointers.

## Tasks

Test-first; tasks in the same group touch disjoint files.

| # | PR | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- | --- |
| 1 | A | The policy, the recorder and the detector: pairs per decision 1, the R2 cases yielding none, answers applied, demo cases yielding none (`src/knowledge/policies.ts`, `src/decide/verify.ts`, `src/decide/links.ts`, `src/types.ts`, `test/decide/links.test.ts`) | A1 | `links.test.ts`: cannot find module `src/decide/links.ts`; `policies.test.ts`: cannot destructure `key` of `POLICIES['possible-same-dose']`, undefined | [x] |
| 2 | A | The tool uses the detector (`src/agent/tools.ts`, `test/agent/tools.test.ts`) | A2 | `tools.test.ts`: expected three pairs (the MMR-II line paired twice) to deeply equal the detector's one, `S1-L3`–`S1-L5` | [x] |
| 3 | A | The record and the CLI: missing lot, unknown products and approval items, two readings, unread dates, leads; sorted JSON; no identity (`src/data/quality.ts`, `src/cli.ts`, `test/cli-quality.test.ts`) | A2 | `cli-quality.test.ts`: cannot find module `src/data/quality.ts` | [x] |
| 4 | A | One test per injected problem type on committed S5a cases (`test/data/injected.test.ts`) | A3 | None of its own: it tests tasks 1–3's code on committed cases and passed on its first run (before task 3, its import of `src/data/quality.ts` would fail) | [x] |
| 5 | B | The `link:` dimension and the two-state fork; a later dose's citation; the plan's lines; the R2 cases through `decide` (`src/decide/assess.ts`, `src/decide/plan.ts`, `test/decide/same-dose.test.ts`) | B1 | `same-dose.test.ts`: line 3 expected `'counts'` to be `'needs_review'`; the later dose's split `[ 'rule:P5' ]` did not include `link:S1-L3~S1-L4` | [x] |
| 6 | C | All 30 conflict cases and every duplicate case (`test/data/conflicts.test.ts`) | C1 | None of its own: it tests PR B's engine and task 7 on committed cases. Its first run failed only on its own over-strict assertion that `gen-050`'s varicella plan keeps its lines exactly; the trace adds line 3, since P1 can block from either line of the pair | [x] |
| 7 | C | The `proposedLinks` join in `decide`; invariant 5 over every S5a pair; the C-F4 replacement; demo-case parity (`src/decide/inputs.ts`, `test/invariants/no-auto-merge.test.ts`) | C1 | `no-auto-merge.test.ts`: the C-F4 replacement expected `proposedLinks: [['S1-L3', 'S1-L4']]` and found none; the S5a test failed reading `proposedLinks`, undefined | [x] |
| 8 | C | The screen labels `link:` (`web/screen.tsx`, `web/screen.test.tsx`) | C1 | `screen.test.tsx`: the Steps region did not contain `Possible same dose: S1-L3 and S1-L4` | [x] |
| 9 | A | Code review 1: an impossible date in either parsed format is listed under `unreadDates` (`src/data/quality.ts`, `test/cli-quality.test.ts`) | A4 | `cli-quality.test.ts`: expected the record to match `{ unreadDates: ['S1-L3', 'S1-L4'] }`; it listed none | [x] |
| 10 | A | Code review 2: the tool drops repeated line ids, so a pair is never a line with itself and is listed once (`src/agent/tools.ts`, `test/agent/tools.test.ts`) | A4 | `tools.test.ts`: expected three pairs (`S1-L3`–`S1-L3` and `S1-L3`–`S1-L5` twice) to deeply equal one, `S1-L3`–`S1-L5` | [x] |
| 11 | A | Code review 3: stamp contents are trimmed and a whitespace-only stamp is absent, so padding alone never makes a second recorder (`src/decide/verify.ts`, `test/decide/links.test.ts`) | A4 | `links.test.ts`: expected `{ duplicates: [], conflicts: [ …(1) ] }` to deeply equal no pair: `(Clinic A)` and `( Clinic A )` read as two recorders | [x] |
| 12 | B | Code review 4: an unsupported entry keeps its recorder, and `readWith` keeps it through alias approval; tests with a distinct recorder and with matching stamps across an approved MMR-II line (`src/decide/verify.ts`, `src/decide/assess.ts`, `src/types.ts`, `test/decide/same-dose.test.ts`) | B1 | `same-dose.test.ts`: the approved MMR-II entry failed to match `{ recorder: 'South Clinic' }` (the stamp was dropped), and matching stamps across the approval gave a conflict instead of none | [x] |
| 13 | B | Code review of PR B, 1: P1 decides in the one-dose reading only if it holds whichever line of a pair is the dose; otherwise the dose is undecided under P1 and `possible-same-dose`, split by the link (`src/decide/assess.ts`, `test/decide/same-dose.test.ts`) | B2 | `same-dose.test.ts`: with P1 approved, line 5 expected `'does_not_count'` to be `'needs_review'` | [x] |
| 14 | B | Code review of PR B, 2: a verdict split by a link cites `possible-same-dose`, as a plan does (`src/decide/assess.ts`, `test/decide/same-dose.test.ts`) | B3 | `same-dose.test.ts`: line 5's rules `[ { id: 'R2', version: 1 } ]` did not contain `possible-same-dose` | [x] |
| 15 | C | Before check 6, teach the source invariant the policy and links: a `link:` id resolves to two read entries of the case; `possible-same-dose` resolves only in a trace that also holds a `link:` dimension; the shared histories gain a recorder, so the determinism and ambiguity properties cover link worlds. Nothing it reports for rules is loosened (`test/invariants/fact-requires-source.test.ts`, `test/invariants/histories.ts`) | C0 | `fact-requires-source.test.ts`: a stamped pair's assessment reported 18 dangling references (the policy in `because.rules` and every `link:` dimension) where none were expected | [x] |
| 16 | C | Decision 1 amended: a conflict needs some pairing of readings, and its link is live only in the worlds whose dates make it one; the invariant 3 property's counterexample and a stamped `hard-01` (`src/decide/links.ts`, `src/decide/assess.ts`, `test/decide/links.test.ts`, `test/decide/same-dose.test.ts`) | C0 | `links.test.ts`: expected no conflicts to deeply equal `[['S1-L3', 'S1-L4']]`; `same-dose.test.ts`: `S1-L1` answered 16 January expected `'needs_review'` to be `'counts'` | [x] |
| 17 | C | Code review of PR C, 1: P1 decides in a one-dose world only if it holds for every joint choice of the live pairs; otherwise the dose is held under P1 and the policy, citing each pair whose choice moves it (`src/decide/assess.ts`, `test/decide/same-dose.test.ts`) | C2 | `same-dose.test.ts`: the 15 March varicella dose expected `'does_not_count'` to be `'needs_review'` | [x] |
| 18 | C | Code review of PR C, 2: a line's trace names the answers and approvals that create or remove a link to it, even when its partner is later (`src/decide/assess.ts`, `test/decide/same-dose.test.ts`) | C3 | `same-dose.test.ts`: line 3's `because.answers` answered 4 March expected `undefined` to equal `[{ line: 'S1-L4', reading: '2025-03-04' }]`; its `because.approvals` expected `undefined` to equal `[alias:MMR-II v1]` | [x] |
| 19 | C | Code review of PR C, 3: invariant 3's remaining splits name an actual conflict of the pinned entries, and the source check rejects a link with a repeated line (`test/invariants/ambiguity-escalates.property.test.ts`, `test/invariants/fact-requires-source.test.ts`) | C4 | `fact-requires-source.test.ts`: a self-link `link:S1-L1~S1-L1` expected `[]` to report it. The invariant 3 check gained `unsettled`, which reports a stale link after pinning to 3 April; the old prefix filter accepted any `link:` id | [x] |
| 20 | C | Code review of PR C, 4: the generated checks compare entries with every dose pointer, duplicate verdicts with a baseline from before the link, and find P1 exceptions from the booklet dates, checking R6 with MMRV (`test/generated.ts`, `test/invariants/no-auto-merge.test.ts`, `test/data/conflicts.test.ts`) | C5 | Stronger checks over working code, so the red was seen through two mutations of `decide`, then reverted. Dropping each proposed pair's later entry failed `no S5a pair is merged`. Holding each later duplicate line failed `every S5a duplicate is proposed` against the baseline | [x] |
| 21 | C | Code review of PR C, 5: the policy's source and `QUESTIONS.md` say detection on any conflicting reading, activation only in a world whose dates conflict (`src/knowledge/policies.ts`, `QUESTIONS.md`, `test/knowledge/policies.test.ts`) | C5 | `policies.test.ts`: the source `'Proposed, not an NCIS fact: QUESTIONS…'` did not match `/any reading/` | [x] |
| 22 | C | PR C verification: the trace keys each interval by line and days, so a line measured twice in one reading renders once each with no duplicate key (`web/trace.tsx`, `web/screen.test.tsx`) | C6 | `screen.test.tsx`: a stamped `hard-01` logged three React errors, `Encountered two children with the same key`, where none were expected | [x] |
| 23 | C | Re-review of PR C: P1 weighs only choices that keep exactly one dose of every one-dose pair, so overlapping links never drop both lines of one dose; a link is cited when it is in a smallest set of pairs that two disagreeing choices differ in (`src/decide/assess.ts`, `test/decide/same-dose.test.ts`) | C5 | `same-dose.test.ts`: with P1 approved, Priorix 1, 20 (stamped) and 15 January, then Varivax 1 February 2025, line 6 was `needs_review` citing `possible-same-dose` where `does_not_count` citing P1 alone was expected | [x] |
| 24 | C | Coordinator decision on the PR C re-review: when no choice keeps one dose of every one-dose pair (three lines pairwise linked) and no line outside the pairs meets P1, the dose is held under P1 and the policy, citing the pairs with a line that meets P1 (`src/decide/assess.ts`, `test/decide/same-dose.test.ts`) | C5 | `same-dose.test.ts`: with P1 approved, Priorix 1 (North Clinic), 10 (South Clinic) and 20 January, then Varivax 25 January 2025, line 6 was `does_not_count` where `needs_review` was expected | [x] |

**PR B deviations, recorded at its code review:**
- The `proposedLinks` join moved from task 5 to task 7, beside the C-F4 replacement it would otherwise break. Until PR C, an assessment can hold two lines under a link it doesn't list; the dimension id names both lines, and nothing is merged or asked.
- MMRV is not offered while the pair's plan is held (check 6).
- The source invariant doesn't yet resolve the policy or `link:` dimensions; task 15 adds them before check 6 runs.

**PR C deviations:**
- Decision 1 amended (task 16, decided by the coordinator for the project owner): a conflict needs some pairing of readings, and its link is live only in the worlds whose dates make it one. The demo stdout and the 300 S5a assessments were unchanged by it.
- The invariant 3 property narrows, once every date is pinned and every item approved, to "anything still `needs_review` is split by `link:` dimensions only" (decision 5). Its property over unsupported entries runs unstamped, and `withUnsupported` keeps the unsupported line unstamped (`QUESTIONS.md`, an unsupported entry's stamp).
- Check 6's "lines": the other vaccine's plan keeps its status, dose, date and lines, and its trace may add the pair's other line, since P1 can block from either (`gen-050`'s varicella plan names both lines).
- Task 4 of PR A and task 6 here had no red of their own: each tests code already written, on committed cases.

## Spec review

REQUEST CHANGES at `9f7f30f` (1 critical, 4 important), resolved as follows:

- **C1, the conflict rule overrode R2** (`hard-01` answered or written as 4 March would be held). Fixed by the second-recorder rule (decision 1a, decided by the coordinator for the project owner). The spec states its cost (no needless escalation on S5a, a one-recorder double record goes unheld) and what an answered date does to a pair. Checks 4 and 5 add the two tests: a same-brand 15-day one-recorder history, and `hard-01` answered 4 March.
- **I1, the engine plan named the wrong files.** Fixed:
  - the detector runs over entries after approvals and answers, and the report reuses `readEntry`;
  - task 5 lists `assess.ts`, `plan.ts` and `inputs.ts`, and task 1 lists `verify.ts`;
  - decision 2 states the two-state fork and what a later dose cites (the policy, never P4);
  - `because.lines` reads line ids from a `link:` id;
  - check 5 adds the hand-built later-dose test;
  - tasks that share a file now sit in different groups.
- **I2, checks 2 and 4 couldn't pass.** Fixed: check 6 runs over all 30 conflict cases, with `link:` *among* `splitBy`, the other vaccine's plan unchanged and no question. The fixed ids are `gen-050` and `gen-017`. Check 2 reads "a clean case in a parsed format".
- **I3, two definitions and a contradicted guard.** Fixed: one predicate, the engine's detector, used by the tool too, with "share an antigen" winning (decision 1). Spec 005 check 10 and the C-F4 test are superseded with a replacement assertion (decision 3). No other invariant test changes.
- **I4, a verdict-changing threshold outside the knowledge layer.** Fixed: the `possible-same-dose` v1 policy holds the window and its source. Held verdicts, plans and the report cite it.
- **Size:** three PRs, about 350, 250 and 200 lines.

## Verification

**PR A**, run at `b90ca4c` by an independent verifier (rerun on the review-fix commits up to `55a78e1`); no key, no network.

| # | Check | Commands | Output (trimmed) | Pass/Fail |
| --- | --- | --- | --- | --- |
| 2 | Report on all 300 cases | `pnpm cli quality --cases data/generated`; a scratch comparison with `data/expected/generated` (verification only) | Pairs, missing lots, unknown products, two-reading dates and leads match the recorded injections; no mismatch. | Pass |
| 2 | Deterministic, offline | Two runs; network denied at the process | Byte-identical; no network call. | Pass |
| 3 | No identity | Scan of every report for each case's identity values | No hit. | Pass |
| 4 | Scratch booklets | Same brand 15 days apart with one recorder; with a stamp on one line; two lines on one date | No pair; one conflict; one duplicate. `hard-01` answered 4 March: no pair. | Pass |
| 4 | MMR with MMRV from text | Priorix and Priorix-Tetra on one date through the query tool | No pair: no MMRV product is mapped. Check 4 amended to a built four-antigen entry, which pairs. | Fail (check amended) |
| - | Full check and CLI parity | `pnpm check`; `cmp` against `main` | 511 tests; byte-identical for hard-01, routine-01, lead-01. | Pass |

After the review fixes, at `b773567`: `pnpm check` exits 0 (511 tests).

**PR B**, run at `020cedc` by an independent verifier; the detector's pairs supplied as links in a scratch script outside the repo (PR C wires them in); no key, no network.

| # | Check | Commands | Output (trimmed) | Pass/Fail |
| --- | --- | --- | --- | --- |
| 6 | All 30 conflicts | Scratch run of the engine with each case's pair; compared with `data/expected/generated` (verification only) | Both lines and the pair's plans `needs_review`, `possible-same-dose` cited, `link:` among `splitBy`, no question, nothing merged; no mismatch. | Pass |
| 5 | All 30 duplicates | Same | Verdicts unchanged from `main`. | Pass |
| 5 | Later dose | Hand-built stamped pair plus a later dose, both variants | Cites the policy, never P4; `because.lines` holds real line ids. | Pass |
| 12 | Recorder through approval | Stamped `MMR-II`, approved, 15 days after an unstamped M-M-R II line | Still a conflict. | Pass |
| - | Full check and CLI parity | `pnpm check`; `cmp` against `main` | 519 tests; byte-identical for hard-01, routine-01, lead-01. | Pass |

After the review fixes, at `95ce6ec`: `pnpm check` exits 0 (521 tests); demo stdout byte-identical to `main`.

**PR C**, run at `3f49e14` by an independent verifier with a real `pnpm ui` on loopback and a real browser; no key, no network.

| # | Check | Commands | Output (trimmed) | Pass/Fail |
| --- | --- | --- | --- | --- |
| 6 | All 300 generated cases | Scratch run of the engine's public path; compared with `data/expected/generated` (verification only) | 30 conflicts held under `possible-same-dose` with the link and no question; 30 duplicates proposed and within decision 4's joint check; critical errors 0. | Pass |
| 6 | Full parity with ground truth | Same | 60 cases differ: all are the unparsed-format cases, escalated `entry_unreadable` exactly as on `main` (needless escalations by spec 007, not critical). | As expected |
| 1 | Stamped hard-01 | A scratch copy with a stamp on line 4; unanswered, 4 March, 3 April | Question asked; pair held under 4 March; settles under 3 April. | Pass |
| 8 | Screen | `pnpm ui`; the stamped case in the browser; screenshot | "Possible same dose: S1-L3 and S1-L4", both ids real rows; no identity value. A duplicate React key warning for `S1-L3`. | Pass (warning fixed in `be7c978`) |
| - | Full check and parity | `pnpm check`; `cmp` against `main` for three assessments and the quality report | 533 tests; all byte-identical. | Pass |

After the review fixes, at `2098a8a`: `pnpm check` exits 0 (537 tests); demo stdout byte-identical to `main`; all 300 generated assessments byte-identical to `5476243`.

## Code review

**PR A**, reviewed at `b90ca4c`: request changes. Report deterministic and identity-free over all 300 cases; demo output unchanged.

- A-F1: an impossible date (`31 Feb 2025`, `31/02/2025`) left the report clean. Fixed in `3808ed0` (listed as unread).
- A-F2: repeated line ids in the query tool produced self-links and duplicate pairs. Fixed in `55a78e1`.
- A-F3: padded stamps (`(Clinic A)`, `( Clinic A )`) made one recorder look like two. Fixed in `b773567` (trimmed; an empty stamp is none).
- A-F4: approving an alias drops the entry's recorder, so a conflict would be missed once the engine uses the detector. Moved to PR B (Tasks row 12).

**PR B**, reviewed at `020cedc`: approve with changes. Old and new engines agree byte for byte on 4,000 recorder-free histories; the fork, the cap, no question and the recorder through approval hold.

- B-F1: with P1 approved, a varicella dose beside a held pair got a confident verdict and plan. Fixed in `023322f` (P1 decides only if it holds for whichever line is the dose).
- B-F2: a later dose split by the link but agreed in both states cited R2 only. Fixed in `bbc1621` (every verdict a link splits cites `possible-same-dose`).
- B-F3: the spec's rows and check 6 didn't match the deviations. Fixed in `95ce6ec` (the `proposedLinks` join moved to PR C row 7; check 6 reworded for MMRV and R6 not offered while the pair's plan is held; row 15 teaches `fact-requires-source` the policy and link dimensions).

**PR C**, reviewed at `5476243`: request changes.

- C-F1 (critical): with P1 approved and two live pairs, excluding one line at a time missed the joint choice, giving a confident `does_not_count`. Fixed in `fe324d2` (P1 weighed over joint choices). Its regression on overlapping pairs (both lines of one dose excluded) found on re-review, fixed in `2ed3bb3` (only choices keeping one line of every pair). A history with no consistent choice (three recorders inside 28 days) is held, not guessed, in `2098a8a` (coordinator decision).
- C-F2: a line's trace omitted the answer that creates or removes its link when the partner is later. Fixed in `3f49e14`.
- C-F3: narrowed invariant 3 accepted stale and self links. Fixed in `0c6ba41` (remaining splits must be conflicts of the pinned entries; self-links rejected).
- C-F4: the generated checks could pass with dropped entries or changed verdicts. Fixed in `6c78773` (full pointer list, a pre-link duplicate baseline, P1 exceptions found from booklet dates, R6 with MMRV).
- C-F5: the policy source contradicted the amended detector. Fixed in `239c002`.

Re-review: C-F2 to C-F5 closed; C-F1 closed after `2ed3bb3`. Size: about 530 lines of code, tests and docs plus a 371-line baseline fixture; accepted unsplit, since the growth is review fixes that belong with the change.
