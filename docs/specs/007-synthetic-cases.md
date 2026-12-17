# 007. Seeded synthetic cases and corruption script

- **Issue:** #8 · **Critical:** no · **Invariants:** 8 (and 7, 9 kept) · **ADRs:** 0007, 0008, 0011
- **Approved:**

## Decisions for the human

1. **Where the ground truth comes from.** If our engine labels the generated cases, the evaluation grades the engine against itself.
   - (a) **Hand-labelled templates.** About 12 small history templates. Each one states the doses in days from birth and the visit day. Each also states, by hand, the ideal outcome per line and antigen and the plan status per antigen, citing the rule behind each label (R1–R7, P1–P5).
     - Every injection slot in a template carries its own hand-stated outcome, for example "S1-L4 read as 4 March: doesn't count (R2, 21 days); as 3 April: counts (R2, 51 days); so `needs_review` and one question".
     - The generator only picks templates, slots and wording, and copies their labels into `data/expected/`. It runs no rule.
   - (b) **The engine on the clean history.** The engine labels the uncorrupted version of each case. It is cheap, but the evaluation is circular, and a rule bug becomes ground truth.
   - (c) **A second, independent reference evaluator** written for the generator. It is independent only if it is written separately, and it doubles the rule code to review.
   - **Recommend (a):** the labels are as independent as the hand-written `hard-01.json`, and the generator stays a text renderer.
     - The cost is low diversity: 300 cases come from about 12 histories.
     - That fits the purpose of this dataset (SPEC.md, Evaluation, dataset b): it measures how messy evidence is handled. Rule coverage is datasets (a) and (c).
2. **Committed output.**
   - (a) **Commit it.** The seeded output is committed, and a test proves it equals what the seed generates.
     - Cases go in `data/generated/<case-id>/`, in the existing layout, with an `index.json` of case id, clinic and visit.
     - Ground truth goes in `data/expected/generated/<case-id>.json`.
   - (b) **Generate it at evaluation time.** Nothing is committed, so S5c's precomputed view and S5d each regenerate the set.
   - **Recommend (a):** reviewers and S5c see the data a number came from (every number traces to rows), and the size is small (text, about 1,500 files).
3. **Size.**
   - (a) About 300 cases (SPEC.md).
   - (b) About 50 (the issue's fallback).
   - **Recommend (a):** generation is a renderer, so 300 cost what 50 do; only review of the committed files grows, and that review is by sampling and the tests.

## Outcome and checks

`pnpm generate` writes about 300 synthetic overseas-record cases across 20 clinics over one month, the same bytes for the same seed. Each case's injected problems and hand-labelled ideal outcome are held apart in `data/expected/generated/`.

| # | PR | Acceptance check |
| --- | --- | --- |
| 1 | A | **Determinism.** A test generates seed 7 twice into two temporary directories and compares every file byte for byte; seed 8 differs. Output never depends on time, locale, the platform or directory order: names are sorted and dates are computed in UTC. |
| 2 | A | **The case layout is the existing one.**<br>• Each case has `booklet.txt`, `child.json { dob, visit }`, `identity.json { name, id }`, and `parent.txt` when it has recollections.<br>• Identity appears only on the booklet's first line, as in `hard-01`, and never in `child.json`, `parent.txt` or `index.json`.<br>• Names are built from invented syllable tables, not lists of real names. IDs follow the NRIC/FIN shape (`T` + 7 digits + a letter, no checksum), as the hand cases do.<br>• Every entry of `index.json` names a case directory, and every directory is listed. |
| 3 | A | **20 clinics, one month, about 300 cases.**<br>• `index.json` holds 300 cases over clinics `C01`–`C20`, every clinic with at least 5 cases.<br>• Visits fall within 2026-11-01 to 2026-11-30.<br>• Booklets mix English, French, Spanish, Malay and German labels and four date formats. The parser reads two of the formats today (`dd/mm/yyyy` and `d Mon yyyy`); the other two are `yyyy-mm-dd` and `dd.mm.yyyy`.<br>• `index.json` records the format and language of each case, so S5d can slice by them. About 80% of cases use the parsed formats. |
| 4 | A | **Ground truth is hand-labelled, not computed** (decision 1).<br>• The generator imports nothing from `src/` but `src/types.ts` and the alias texts of `src/knowledge/products.ts` (data, not rules); a lint rule enforces it.<br>• Each template label cites a rule id.<br>• A margin test shows that placing a template in any month keeps every interval and age at least 7 days from the thresholds its labels depend on. Thresholds are hand-copied constants citing their rules: 28 days (R2, R4), 3 calendar months (R3), the first birthday (P3), 15 months and 13 years (R5). Templates that sit on a boundary are pinned to fixed dates instead. |
| 5 | B | **The six injected problems** (SPEC.md, Data), each recorded in the case's expected file with its kind, lines and hand-stated effect. Each kind is in at least 30 cases, and about 20% of cases have none. A test per kind checks the rendered text on a fixed case. See the table below. |
| 6 | B | **Committed output matches the seed.** An evaluation-harness test regenerates seed 7 into a temporary directory and compares it, byte for byte, with `data/generated/` and `data/expected/generated/`. |
| 7 | A, B | **Ground truth stays out of runtime** (invariant 8).<br>• The generator and its tests live in `evals/`, the evaluation harness, which is the only code that may write or read `data/expected/`.<br>• The ESLint guard forbids `src/` and `web/` from importing `evals/` or `data/expected/`. A probe test, like `test/web-guard.test.ts`, proves it.<br>• CLI stdout for `routine-01`, `hard-01` and `lead-01` is unchanged. |

**Injected problems and their hand-stated effects** (check 5):

| Problem | What the text shows | Ideal outcome recorded | Report owned by |
| --- | --- | --- | --- |
| Ambiguous date | A slot's date written `dd/mm/yyyy` with both parts ≤ 12 | The slot's hand-labelled readings and outcomes. Where they differ: `needs_review` and one question on that line; otherwise the shared outcome, no question. | Engine today (question); S5d scores it |
| Unknown alias | A slot's brand as `MMR-II` (proposed alias) or an invented misspelling (`Prioriks`, `Varivaks`) | That line `unsupported`, with the slot's hand-labelled plan statuses. For `MMR-II`, also the clean labels once `alias:MMR-II` v1 is approved, which feeds S5c's `ops-approve-01`. | Engine today; S5c counts; S5d scores |
| Duplicate entry | The same dose written twice on one date, possibly in two formats | One true dose. The pair is a possible same dose, both lines `needs_review`, never merged (invariant 5). | S5b |
| Conflicting clinic record | A second clinic's stamp for the same dose on a different date | One true dose. The pair is a possible same dose, both lines and the slot's antigens' plans `needs_review`. | S5b |
| Missing lot number | A line's `Lot XX000X` removed (templates write one on most lines) | No change to any outcome: lots decide nothing. It is recorded for the data-quality report. | S5b |
| Parent recollection | `parent.txt` lines describing a dose | Each line a lead, not a dose (invariant 4); outcomes unchanged | Engine today; S5b reports |

**What an expected file holds:** the template id and the true history (product key and date of each dose given). It also holds each injection (kind, lines, effect) and the ideal outcome: per line and antigen a status, per antigen a plan status, the question line or none, leads, possible same-dose pairs, and any approval that changes the outcome.

- The ideal is what a careful nurse concludes from this evidence. An unparsed format such as `2025-04-03` therefore keeps its true outcome: if the system escalates it, S5d counts a needless escalation, not a critical error.
- Plan dates are not recorded: deriving them would mean applying the rules, so S5d compares plan statuses only.

**Model recordings: none.** Generated cases have no replay recordings, so `pnpm cli assess` on one stops with a replay miss (invariant 12); it never makes a live call. This means:
- **S5d variant 1** (rules on clean structured records) can run on the `history` in each expected file, inside the harness, with no model.
- **Variants 2 and 3, and the pipeline runs behind S5c's numbers,** need model pointers. Those slices decide between recording once in `record` mode (needs a key, costs money, and its output must be reviewed for leaks) and a stand-in.
- **A stand-in that points from the expected file is ruled out:** the agent would read ground truth (invariant 8).
- **Recording stays out of scope here:** it is neither cheap nor deterministic.

## Plan

- **Approach:** `evals/generate.ts` takes `--seed` and `--out`. For each case it draws, from a per-case seeded stream:
  - a clinic, a visit day, a template, a placement and a language and format;
  - an invented name and ID, and 0–2 injections from the template's labelled slots.

  It renders the text and writes the case files plus the expected file. It is a renderer: every outcome is copied from a template.
- **Reuse:** `node:crypto`'s SHA-256 over `seed:case:draw` as the random stream, about 10 lines: stdlib, the same bytes on every platform, and each case's draws are independent of the others. Plus `node:fs`, and whole-day UTC arithmetic with the built-in `Date`: templates are in days from birth, so the generator never adds months and needs nothing from the engine's calendar.
  - fast-check (already a dev dependency) fits a dev script, but its sampling isn't promised stable across versions, so a minor upgrade could rewrite all committed output. It stays for property tests only.
- **New dependencies:** none.
- **Clinical facts:** brands and aliases come from the knowledge base only. A booklet's vaccine label in its language (such as French `ROR`) is decoration; the product is always read from the brand. Invented misspellings are noise, not products. Template labels cite approved rules or say which proposed rule makes a dose `needs_review`. No new clinical fact.
- **Out of scope:**
  - model recordings and any model call;
  - detecting duplicates and conflicts, and the data-quality report (S5b);
  - the operations view (S5c);
  - metrics and variants (S5d);
  - changing the parser to read more formats;
  - adding generated cases to the UI's case list.

**PR split** (about 400 changed lines each, generated data excluded):
- **PR A, clean cases (checks 1–4, 7).** The random stream, the templates with their labels and margins, the clean renderer, `index.json` and the determinism test. It adds `evals/**/*.test.ts` to vitest's include, the lint guard and a `generate` script. **Demo:** `pnpm generate --seed 7 --out /tmp/cases` shows clean cases with their expected files.
- **PR B, injections and committed set (checks 5–7).** The six injections from labelled slots, and the committed seed-7 output with the test that it matches. **Demo:** a count of cases per problem kind from `data/expected/generated/`, and three cases opened side by side with their expected files.

## Tasks

Test-first; tasks in the same group touch disjoint files.

| # | PR | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- | --- |
| 1 | A | Seeded stream and determinism: two runs byte-identical, another seed differs (`evals/random.ts`, `evals/generate.test.ts`) | A1 | | [ ] |
| 2 | A | Templates with hand labels citing rules, and the margin test (`evals/templates.ts`, `evals/templates.test.ts`) | A2 | | [ ] |
| 3 | A | Clean case rendering, identity on line 1 only, invented names, 20 clinics, one month, `index.json` (`evals/generate.ts`) | A1 | | [ ] |
| 4 | A | Lint guard: `src/` and `web/` can't import `evals/` or `data/expected/`; `evals/` imports only `src/types.ts` and the knowledge tables (`eslint.config.js`, `test/evals-guard.test.ts`) | A3 | | [ ] |
| 5 | B | One injection kind per task, from the template's labelled slots, each with a rendered-text test and its expected record (`evals/inject.ts`, `evals/inject.test.ts`) | B1 | | [ ] |
| 6 | B | Commit seed 7's output; the harness test that it matches the seed (`data/generated/`, `data/expected/generated/`, `evals/committed.test.ts`) | B2 | | [ ] |

## Spec review

## Verification

## Code review
