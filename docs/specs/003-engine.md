# 003. Engine in CDSi vocabulary, and nurse answers rerun

- **Issue:** #4 · **Critical:** yes · **Invariants:** 1, 2, 3, 6, 9 · **ADRs:** 0002, 0003, 0005, 0006, 0011
- **Approved:**

## Decisions for the human

1. **Interval baseline and same-day entries** (QUESTIONS.md, S1). Which earlier dose a later dose's interval is measured from:
   - (a) CDSi: the immediately previous dose of that antigen, counted or not, and an entry on the same date counts as a previous dose (Logic Specification v4.6, rule CALCDTINT-1 on p29 and the glossary's "Previous Vaccine Dose Administered" on p114);
   - (b) the last dose that counted.

   **Recommend (a):** a public standard rather than our own reading. CDSi case 2013-0573 forecasts the repeat 28 days after the invalid dose. A same-day duplicate then gets the same verdicts whether it is one dose written twice or two doses: the first counts and the second fails R2 at 0 days. So it needs no question, and its reason names the other line. Effect on `hard-01` answered "4 March": (a) gives a repeat from 1 Apr 2025, (b) from 11 Mar 2025.
2. **Past varicella dose 2 under 13 while P4 is proposed.** P4 says a gap of 28 days or more counts. What the engine assumes when P4 is out of force:
   - (a) no rule judges a gap under 3 months, so every gap under 3 months is `needs_review`, and R3 v2 (`appliesTo: 'both'`) says that a gap of 3 calendar months or more counts;
   - (b) as (a), but R3's 3 months is also a past-dose minimum, so a gap under 28 days settles as `does_not_count`;
   - (c) R3 stays plan-only, so every varicella dose 2 under 13 is `needs_review`.

   **Recommend (a):** only an approved source decides. A dose given on the NCIS interval counts, and the 2026-12-17 resolution that R3 doesn't set a past-dose minimum is kept. (b) gives R3 a role that resolution rejected, and (c) escalates routine histories. R3 v2 needs your sign-off as a new version.
3. **Date of birth and visit date.** No case holds a date of birth today, and the age rules need one.
   - (a) A per-case `child.json` `{ dob, visit }`. It is synthetic, checked at the boundary, read by code only and never sent to the model. The visit date is invariant 9's as-of date.
   - (b) Parse the date of birth from the booklet in S3.

   **Recommend (a)** now, and (b) is designed, not built. `hard-01` gets `dob: 2023-06-15` (20 months at dose 1) and `visit: 2025-05-20`. The owner of `data/expected/` confirms that these match the ground truth.
4. **Split.** (a) Four linked PRs against #4, which stays open until PR 4 merges; (b) one PR of about 1,200 lines. **Recommend (a):** each PR is about 400 lines or less and testable on its own, and the riskiest core comes first.

## Outcome and checks

The engine judges every MMR and varicella dose per antigen, under every approved rule, in every world. Proposed items, answers and approvals only pin worlds, and the assessment cites a source for every fact.

| # | PR | Acceptance check |
| --- | --- | --- |
| 1 | 1 | **Approved past-dose rules.** The R2, R4 and R7 pairs in `rule-examples.ts` (read as-is, never edited) give their stated status through `assess`. Third doses, an `extraneous` dose after two that count, a same-day duplicate (decision 1), and an R4 band set by the age on the dose date each have a test. A visit at 18 or older escalates as `outside_ncis_ages`. |
| 2 | 1 | **Worlds.** Each world orders its own doses, so `order_ambiguous` goes. A verdict whose worlds disagree is `needs_review`, with `splitBy` listing only the dimensions that change it on their own. Above 4,096 worlds the case escalates as `too_many_worlds`, with the lines of every ambiguous fact. |
| 3 | 1 | **CDSi calendar** (CALCDT-1 to CALCDT-6): 31 Jan + 1 month = 1 Mar; 29 Feb 2024 + 1 year = 1 Mar 2025; years, then months, then days. |
| 4 | 1 | **Why-trace.** Every verdict carries `because`: the rule `{ id, version }` and its inputs (line ids, pinned readings, alias→product→antigen links, later also approvals). A fact without one fails `tsc` (`types.check.ts`). `fact-requires-source.test.ts` resolves every reference in `hard-01` and in the property-test assessments. An escalation keeps its reason and lines. |
| 5 | 2 | **Proposed rules escalate.** P1–P4 are dimensions (`rule:P1` … `rule:P4`). Without approval, each P pair's `ifInForce` side that differs is `needs_review`, naming the rule and its precedent. A repeat MMR gap of 24–27 days is `needs_review` (QUESTIONS.md), and R2's pair still shows `does_not_count` in the world without P2. Decision 2 has a test at 27 days, 28 days and 3 months. |
| 6 | 2 | **Products.** A pointed line with a proposed alias or an unmapped product is an entry with status `unsupported` and a visible reason (`unknown-product v1`). Its dimension `product:LINE` covers every antigen set it could hold (the proposed alias's product is one of them), so other verdicts escalate only when it matters. Varicella entries are readable. |
| 7 | 2 | **Approvals** (ADR 0011). A record `{ item, role, basis, date, simulated: true }` is validated at the boundary, and each of these is rejected with a reason: wrong version, an approved or unknown item, another role, a blank basis, a bad date, a missing marker. A valid one pins `rule:P*` in force, or a proposed alias's entries to its product. Approving `alias:MMR-II` changes only its own entries; `hard-01` stays byte-identical. |
| 8 | 2 | **Properties** (fast-check, already approved): (inv. 3) a settled verdict holds when any dimension is pinned to any reading; (inv. 6) a settled verdict holds under every subset of approvals; (inv. 9) shuffled approvals, answers and pointers give byte-identical JSON. |
| 9 | 3 | **Answers rerun code only.** `decide(evidence, child, inputs)` is pure, and a lint rule stops `src/decide/` importing `src/agent/`. `pnpm cli assess hard-01 --answer S1-L4=2025-04-03` gives dose 2 `counts` for measles, mumps and rubella and the MMR series complete. `=2025-03-04` gives `does_not_count` and a repeat from 2025-04-01. `="I don't know"` stays `needs_review` with the same question. An answer naming no entry, or no reading of it, is rejected. |
| 10 | 3 | **Question.** `conflicting-date v1` asks about the date dimension in the most `splitBy` lists (ties go to line order). A split caused only by proposed items asks nothing and names the items awaiting approval. |
| 11 | 3 | **Plan.** The R1, R3, R5 and R6 pairs pass through `plan`. The next dose per antigen uses R1 for dose 1, and R2, R3 or R4 for later doses from the decision 1 baseline. MMRV is offered only when R5 allows it, with R6's consent flag. Each world gets a plan: if dose counts agree, the latest earliest date is shown; if they differ, or an `unsupported` entry could change the plan, it is `needs_review`. A travel dose is a nurse-confirmed input `--travel S1-Ln`, which brings R7 into force. |
| 12 | 4 | **CDSi conformance.** 12 cases from the CDSi test cases (table below) each give the CDC result or the Singapore deviation labelled in the fixture, and each deviation names the rule or decision behind it. |
| 13 | all | `pnpm check` passes, and the Verification section records `pnpm cli assess hard-01` before and after each PR. |

## Plan

- **Approach:** `assess` enumerates dimensions (date readings, `rule:P*`, `product:LINE`) into worlds. In each world, every antigen's doses are walked in date order under the approved rules (ADR 0003's vocabulary: minimum age and interval, per-rule grace through P2's `graceFor`, live-virus conflict as P1, and `extraneous`). Verdicts are then compared across worlds per `(line, antigen)`. Answers and approvals are inputs that remove readings from a dimension before enumeration. `run.ts` splits into the model step (`investigate`) and the pure `decide`. SPEC.md invariant 1 gains `extraneous` (ADR 0003 already accepts it).
- **Reuse:** `Date.UTC` arithmetic for CDSi dates (decided: no date library); `as const` and literal types for dimension ids; fast-check for properties; ESLint's `no-restricted-imports` for the import boundary. Hand-written: the world product, about 15 lines with no library.
- **New dependencies:** fast-check, approved in QUESTIONS.md, added in PR 2.
- **CDSi source (PR 4):** *CDSi Test Cases – Healthy Childhood and Adult*, version 4.47, updated October 2026, `cdsi-healthy-childhood-and-adult-test-cases-v4.47.xlsx` (SHA-256 `04aee59f…0f9a`), from the CDC CDSi page (https://www.cdc.gov/iis/cdsi/index.html, reviewed 9 Nov 2026), read on 2026-12-17. The logic rules cited are from *Logic Specification for ACIP Recommendations* v4.6 (13 Dec 2024). **Terms:** the CDSi page states none. CDC's [Use of Agency Materials](https://www.cdc.gov/other/agencymaterials.html) says most of its website material is public domain and "may be freely used or reproduced without obtaining copyright permission". It asks for attribution, no implied endorsement, and no change to substantive content. The fixture therefore keeps CDC's values verbatim, beside our expectation in a separate field, with the attribution and a no-endorsement line, and the extract gets a row C1.

  | CDC id | Case | CDC | Singapore | Deviation |
  | --- | --- | --- | --- | --- |
  | 2013-0540 | MMR 1 at 12 months − 5 days | Not Valid | `needs_review` | P3 proposed |
  | 2013-0541 | MMR 1 at 12 months − 4 days | Valid | `needs_review` | P3 proposed; P2 v1 has no grace on age |
  | 2013-0542 | MMR 1 at 12 months | Valid; dose 2 from 2026-11-09 | `counts`; from 2026-11-06 | NCIS has no 13-month dose 2 age |
  | 2013-0544 | MMR 1→2 at 28 days | Valid | `counts` | none |
  | 2013-0573 | MMR 1→2 at 23 days | Not Valid; repeat from 2026-11-06 | `does_not_count`; same date | none (decision 1) |
  | 2013-0574 | MMR 1→2 at 24 days | Valid | `needs_review` | P2 proposed |
  | 2013-0547 | VAR → MMR at 27 days | MMR Not Valid | `needs_review` | P1 proposed |
  | 2013-0548 | VAR → MMR at 28 days | Valid | `counts` | none |
  | 2013-0808 | VAR 1→2 at 27 days, under 13 | Not Valid | `needs_review` | P4 proposed (decision 2) |
  | 2013-0809 | VAR 1→2 at 28 days, under 13 | Valid | `needs_review` | P4 proposed |
  | 2013-0810 | VAR 1→2 at 23 days, 13 or older | Not Valid | `does_not_count` | none (R4) |
  | 2013-0811 | VAR 1→2 at 24 days, 13 or older | Valid | `does_not_count` | P2 v1 covers R2 only |

- **Out of scope:** MMRV and LAIV products (none is in the product table, so `Priorix-Tetra` is `unsupported`, and a past MMRV dose at 13 or older stays open); parsing the date of birth from text; duplicate proposals across sources (S5b); the UI (S4); the remaining CDSi cases; ICE or Cicada as oracles.

## Tasks

Test-first, with one commit at green per task, and every commit passes `pnpm check`. Tasks in the same group touch disjoint files, and groups run in order.

| # | PR | Task (files) | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- | --- |
| 1 | 1 | CDSi calendar and age-on-date (`src/decide/calendar.ts`, test) — check 3 | A | | [ ] |
| 2 | 1 | Dimensions, worlds, cap, `splitBy` (`src/decide/worlds.ts`, test) — check 2 | A | | [ ] |
| 3 | 1 | `child.json` boundary, `hard-01` data, VARIVAX readable (`src/run.ts`, `src/decide/verify.ts`, `data/cases/hard-01/child.json`, tests) — decision 3 | A | | [ ] |
| 4 | 1 | Series walk with R2, R4, R7, baseline, same day and `extraneous`; R2/R4/R7 pairs; SPEC.md invariant 1 (`src/decide/assess.ts`, `src/types.ts`, `test/decide/assess.test.ts`, `test/knowledge/rules.test.ts`) — checks 1, 2 | B | | [ ] |
| 5 | 1 | `because` trace type and resolver test (`src/types.ts`, `test/knowledge/types.check.ts`, `test/invariants/fact-requires-source.test.ts`) — check 4 | C | | [ ] |
| 6 | 2 | P1–P4 dimensions; P pairs; the 24–27 day case; decision 2 with R3 v2 (`src/decide/assess.ts`, `src/knowledge/rules.ts`, tests) — check 5 | D | | [ ] |
| 7 | 2 | `unsupported` entries and `product:LINE` (`src/decide/verify.ts`, `test/decide/verify.test.ts`) — check 6 | D | | [ ] |
| 8 | 2 | Approval boundary and pinning (`src/decide/approvals.ts`, test) — check 7 | E | | [ ] |
| 9 | 2 | Add fast-check; properties for invariants 3, 6 and 9 (`package.json`, `test/invariants/*.property.test.ts`) — check 8 | F | | [ ] |
| 10 | 3 | `decide` split, import lint rule, answers and travel inputs at the boundary, CLI flags (`src/run.ts`, `src/cli.ts`, `src/decide/inputs.ts`, `eslint.config.js`, tests) — check 9 | G | | [ ] |
| 11 | 3 | Question selection (`src/decide/question.ts`, test) — check 10 | G | | [ ] |
| 12 | 3 | Plan: R1, R3, R5, R6 pairs and the per-world earliest date (`src/decide/plan.ts`, test) — check 11 | G | | [ ] |
| 13 | 3 | `hard-01` answers end to end (`test/hard-01.test.ts`) — check 9 | H | | [ ] |
| 14 | 4 | Extract row C1; CDSi fixture and conformance test (`docs/ncis-extract.md`, `test/cdsi/cases.ts`, `test/cdsi/conformance.test.ts`) — check 12 | I | | [ ] |

PR 1: checks 1–4 and 13, tasks 1–5, about 400 lines. PR 2: checks 5–8 and 13, tasks 6–9, about 380 lines. PR 3: checks 9–11 and 13, tasks 10–13, about 380 lines. PR 4: checks 12 and 13, task 14, about 80 lines plus the fixture. Each PR records its own Verification rows.

## Spec review

## Verification

## Code review
