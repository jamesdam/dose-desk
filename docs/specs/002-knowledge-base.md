# 002. Knowledge base as typed modules

- **Issue:** #3 · **Critical:** yes · **Invariants:** 2, 6, 9 · **ADRs:** 0001, 0002, 0004, 0005, 0006, 0011
- **Approved:** project owner, 2026-12-17. Decisions: 1 (a) no policy status, 2 (a) R5 plan-only and R7 needs givenForTravel, 3 (a) two linked PRs.

## Decisions for the human

1. **Policy status.** (a) Policies carry a key `{ id, version }`, a trigger and a source, but no status; (b) they get the same approval model as rules. **Recommend (a):** a policy only asks a question or escalates, so it can't decide a verdict. SPEC.md, ADR 0011 and ADR 0001 are amended to match in this commit.
2. **Two readings that the NCIS leaves open.**
   - **R5:** (a) it only plans (which product to offer at 13 or older); (b) it also judges a past MMRV dose given at 13 or older. **Recommend (a):** Q9 is about the product to use, so a past dose at 13 or older is "NCIS silent" (QUESTIONS.md).
   - **R7:** (a) it applies only with an explicit `givenForTravel: true` input, and a dose before 12 months with no stated reason falls under P3 (`needs_review` until P3 is approved); (b) every dose given at 6–11 months is treated as R7. **Recommend (a):** the reason is evidence, not an assumption (QUESTIONS.md).
3. **Split.** (a) Two linked PRs against #3, which stays open until PR 2 merges; (b) one PR of about 420 lines. **Recommend (a):** the rules get their own review.

## Outcome and checks

R1–R7, P1–P4, the demo products and aliases, and two policy records exist as typed, sourced, versioned, readonly data for S2b. S1 behaviour is unchanged.

| # | PR | Acceptance check |
| --- | --- | --- |
| 1 | 1 | `test/knowledge/types.check.ts` (compiled by `tsc`, ignored by the runner) has one fixture that compiles and a `@ts-expect-error` for each of these: an approved item without `approval`, basis, role or date; a proposed item without `silence`, or with `approval`; a proposed rule without `precedents`; R1's pair with flag outcomes; a table entry whose key isn't its item id; assigning to a rule field. |
| 2 | 1 | `sources.test.ts`: each id has exactly one current version across all tables. Every `{ ref, quote }` lies inside the quoted text of its row in `docs/ncis-extract.md`. Every approved rule's `thresholdText` ("4 weeks", "12-47 months", "six to eleven months" …) lies inside one of its own quotes. |
| 3 | 1 | R1–R7 are `approved`, P1–P4 `proposed`. Each has an `appliesTo: 'plan' \| 'past dose' \| 'both'` taken from SPEC.md, with R5 and R6 `plan`. Each P rule has a `silence: "NCIS silent: …"` note and `precedents` refs (P3: F3 and F5). R2, R3, R4, R7, P3 and P4 name the `antigens` they judge. |
| 4 | 1 | `rule-examples.ts` `satisfies Record<RuleId, BoundaryPair>`, so a missing rule doesn't compile. The pair type is a union: a dose status for past-dose rules, an earliest due date for R1 and R3, `mmrvAllowed` for R5 and `consentFlag` for R6 (both with a planned vaccine and dose). An approved pair states its rule judged alone. P1–P4 outcomes are labelled `ifInForce`: as proposed, the differing side is `needs_review`. The test asserts each pair is one day apart, away from month-ends, cites one of the rule's refs and has different outcomes. R2's pair (27 vs 28 days) runs through `assess` now. |
| 5 | 2 | The matcher returns aliases `{ key, status, product }` and matches an alias as a run of whole tokens. `MMR M-M-R II 11 Feb 2025` gives M-M-R II; `M-M-R`, `M-M-R IIb` and `Priorix-Tetra` give nothing; `MMR-II` gives the proposed alias. |
| 6 | 2 | **No silent omission.** `verify` accepts an entry only if its alias is approved and its product's antigens are all measles, mumps or rubella. A pointed `MMR MMR-II 03/04/2025` and a pointed `VAR Varivax 11 Feb 2025` each give `escalated/entry_unreadable`. An unpointed `MMR-II` line gives `coverage_gap`. |
| 7 | 2 | `products.test.ts`: label quotes L2 and L3 pass check 2. Each approved alias is a word, ignoring case, of its product's quote. An empty antigen list doesn't compile. |
| 8 | 2 | `policies.test.ts`: for hard-01, `conflicting-date v1` gives "Booklet line 4 reads 03/04/2025. Is it 4 March or 3 April? Is there another date on that page that shows the format?". The answers are each reading plus "I don't know", which stays `needs_review`. `unknown-product v1` is a record only: key, trigger, source and effect `unsupported`. |
| 9 | both | `pnpm check` passes, and `pnpm cli assess hard-01` is byte-identical to `main`. |

## Plan

- **Types** (`src/types.ts`, extending S1):
  - `KnowledgeItem` is a union on `status`. `approved` needs `sources` and `approval`. `proposed` needs `silence: \`${'NCIS' | 'Label'} silent: ${string}\``, has `approval?: never`, and needs `precedents` on rules.
  - `sources` replaces S1's `source`, as `readonly [{ ref, quote }, ...]`. The extract is the one home for each ref's document, section, URL and date.
  - `Antigen` adds `'varicella'`. Antigens are a non-empty readonly tuple; products carry `manufacturer` from the label.
- **Tables:** each one is `as const satisfies { readonly [K in Id]: Item & { key: { id: K } } }`, so link types are literal. An alias's `product` is a `ProductKey`.
- **Extract (PR 1):** fix the intro. Make Q10 and Q11 verbatim (checked 2026-12-17: NCIS p3 "…in children age 12-47 months is associated with higher risk of febrile seizures…", MOH "…infants aged six to eleven months travelling to countries with measles outbreaks or high measles incidence…"). Add a "Product labels" section (L1–L3) and a "Foreign precedent, not Singapore policy" section (F1–F5). R1 cites Q1 and Q4; R6 cites Q8 and Q10.
- **R4:** Q7's quote stays "2-dose series 4-8 weeks apart". "A longer gap is still valid" is a separate `interpretation` field, citing SPEC.md, for the human to confirm.
- **Sources** (all checked 2026-12-17 unless marked):

  | Ref | Source | Use |
  | --- | --- | --- |
  | L1 | PRIORIX US label, §1, [FDA](https://www.fda.gov/media/189623/download); manufacturer line "Manufactured by GlaxoSmithKline Biologicals Rixensart, Belgium" | Priorix antigens |
  | L2 | M-M-R II label, §1 Indications and Usage, [DailyMed setid 0a9e384f-e717-436b-b9a0-15e53cef0862](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=0a9e384f-e717-436b-b9a0-15e53cef0862), SPL v44, archive publication date 2026-10-15, SPL effective date 2025-11-07; Merck Sharp & Dohme LLC | M-M-R II antigens. `MMR-II` doesn't occur in this label (searched), so the alias is proposed with "Label silent". |
  | L3 | VARIVAX label, §1, [DailyMed setid 524cf052-e90e-4595-af0a-608edbe9bd31](https://dailymed.nlm.nih.gov/dailymed/drugInfo.cfm?setid=524cf052-e90e-4595-af0a-608edbe9bd31), SPL v48, archive publication date 2026-08-17, SPL effective date 2026-08-06; Merck Sharp & Dohme LLC | VARIVAX antigens |
  | F1 | CDC, *Timing and Spacing of Immunobiologics* (24 Jul 2024): live vaccines "should be separated by at least 4 weeks"; the 4-day grace "should not be applied to this 4-week interval" | P1 |
  | F2 | Same page: "vaccine doses administered ≤4 days before the minimum interval or age are considered valid" | P2 |
  | F3 | UK Green Book, ch. 21 Measles (updated 14 Apr 2026): doses "given before their first birthday … should be discounted" | P3 |
  | F4 | ACIP, *Prevention of Varicella*, MMWR 2007 ([rr5604a1](https://www.cdc.gov/mmwr/preview/mmwrhtml/rr5604a1.htm)), and Pink Book ch. 22 Varicella: a dose 2 at least 28 days after dose 1 under 13 "is considered valid" (verified after PR 1 review) | P4 |
  | F5 | Pink Book ch. 22 Varicella, Vaccination Schedule and Use: "Minimum age for dose 1 is 12 months" | P3 (varicella) |

  SNOMED CT "contains only" codes: `871831003` for Priorix and M-M-R II, and `871919004` for VARIVAX (International Edition 2026-07-01, public FHIR terminology server).
- **Matcher and verify (PR 2):** the matcher replaces `productsIn` in `products.ts`. `verify` keeps S1's readable-entry rule and adds the filter in check 6. Proposed aliases and varicella stay unreadable until S2b gives them worlds and an engine.
- **Policies:** a union on `trigger`. The question is a function of typed readings, so no placeholder can ship unfilled; dates are formatted with `Intl.DateTimeFormat('en-GB', { timeZone: 'UTC' })`.
- **Reuse:** `as const`, `satisfies`, literal, template-literal and mapped types, `Readonly`, and `@ts-expect-error` under `tsc`; `node:fs`; `Intl`. **Hand-written:** a parser for the extract's table rows (~10 lines), for a format we own. **New dependencies:** none.
- **Out of scope:**
  - S2b: wiring R1, R3–R7 and P1–P4 into the engine, approval records, the why-trace, `unsupported` and `unknown-product`'s behaviour, and varicella and proposed-alias entries.
  - S2c (#5): coverage's month-name heuristic, which fires on "May" in a name or header. Decide it against `routine-01`'s real lines and keep `2nd of June` and `June the 2nd` as gaps.
  - S3: agent tool sequencing. Also out: CVX and ATC codes.
- **Human rule review:** PR 1's description carries a table of each rule's parameters, `appliesTo`, `thresholdText` and quote. A matching quote can't catch a wrong number.

## Tasks

Serial, test-first, one commit at green per task; each commit passes `pnpm check`.

| # | PR | Task | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- |
| 1 | 1 | `sources.test.ts` and the extract parser; extract intro and row L1; `sources` on R2 and Priorix (check 2) | `TypeError: Cannot read properties of undefined (reading 'filter')` (no `sources` yet); then `expected [ Array(1) ] to deeply equal []` with `Priorix L1: PRIORIX is a vaccine indicated…` (no row L1) | [x] |
| 2 | 1 | Status union, key-to-id tie, `appliesTo`, `precedent`; `types.check.ts` (check 1) | `tsc`: `Module '"../../src/types.ts"' has no exported member 'Rule'` and `'Table'`, and `Unused '@ts-expect-error' directive` on all eight invalid cases | [x] |
| 3 | 1 | R1, R3–R7 with verbatim Q10 and Q11 rows and `thresholdText`; `rule-examples.ts`, `rules.test.ts` (checks 3, 4) | `expected [ 'R2 approved both' ] to deeply equal [ 'R1 approved plan', …(6) ]`; each of R1, R3–R7's pair tests failing on a missing rule; threshold test `TypeError: Cannot read properties of undefined (reading 'filter')` (no `thresholdText`) | [x] |
| 4 | 1 | P1–P4 with F1–F4 rows and `ifInForce` pairs (checks 3, 4) | `expected [ 'R1 approved plan', …(6) ] to deeply equal [ 'R1 approved plan', …(10) ]`; `tsc`: `Property 'precedent' does not exist` in the precedent-row test (no proposed rule yet) | [x] |
| F1 | 1 | Review fix 1: an approved pair states its rule judged alone; R2-under-P2 case recorded for S2b | none: documentation and QUESTIONS.md only, no behaviour change | [x] |
| F2 | 1 | Review fix 2: pairs typed by what each rule decides; R5 `mmrvAllowed` and R6 `consentFlag` with a planned vaccine and dose | `tsc`: `Unused '@ts-expect-error' directive` on R1 with flag outcomes | [x] |
| F3 | 1 | Review fix 3: `antigens` on R2, R3, R4, R7, P3, P4; the engine takes R2's antigens from the rule | `expected { R2: undefined, R3: undefined, …(4) } to deeply equal { …(6) }` | [x] |
| F4 | 1 | Review fix 4: `precedents` list; verbatim F4; new F5 (Pink Book varicella) for P3 | `TypeError` on `rule.precedents` (undefined) in the precedent-row test and the P3 test | [x] |
| 5 | 2 | M-M-R II, VARIVAX, aliases, SNOMED codes, rows L2 and L3; the token-run matcher; `verify.ts` and `verify.test.ts` (checks 5–7) | `TypeError: aliasesIn is not a function`; `TypeError: Cannot convert undefined or null to object` (no `ALIASES` or `PRODUCTS`); `MMR M-M-R II 11 Feb 2025` gave `expected { kind: 'escalated', …(2) } to deeply equal { kind: 'verified', …(1) }`; unpointed `MMR-II given` gave `expected { kind: 'verified', …(1) } to deeply equal { kind: 'escalated', …(2) }`; `tsc`: no exported member `PRODUCTS` | [x] |
| 6 | 2 | `policies.ts`, `policies.test.ts`; policies join the id check (check 8) | `Error: Cannot find module '../../src/knowledge/policies.ts'` in `policies.test.ts` and `sources.test.ts` (no policies yet) | [x] |
| F5 | 2 | PR 2 review fix 1: the matcher returns one alias per mention, so a line naming a product twice is unreadable | `expected { kind: 'verified', …(1) } to deeply equal { kind: 'escalated', …(2) }` for `M-M-R II M-M-R II 11 Mar 2025` | [x] |
| F6 | 2 | PR 2 review fix 2: `ProductKey` is derived from the keys in `PRODUCTS`, so a missing version doesn't compile | `tsc`: `Unused '@ts-expect-error' directive` on `{ id: 'Priorix', version: 99 }` | [x] |
| F7 | 2 | PR 2 review fix 3: L2 and L3 date fields named; L1's manufacturer line quoted; reading order in QUESTIONS.md | none: documentation and source data only, no behaviour change | [x] |

PR 1: checks 1–4 and 9, tasks 1–4. PR 2: checks 5–9, tasks 5–6. Each PR records its own Verification rows.

## Spec review

Two reviews (A, F), both "approve with changes". Every critical and important point is applied:

- F1 (critical): matching over runs of whole tokens, so `M-M-R II` can match (check 5).
- F2 (critical) / A3: sources are `{ ref, quote }` lists, Q10 and Q11 are verbatim, and `thresholdText` lies inside a quote (checks 2, 3).
- F3 (critical): `appliesTo` on every rule, R5 and R6 plan-only, and past MMRV at 13 or older goes to QUESTIONS.md (decision 2).
- A1 (critical) / F5: approved MMR-only aliases are the only path into S1's engine; varicella and proposed aliases are unreadable, and coverage is kept (check 6).
- F4 / A4: pair outcomes are typed per kind, with `ifInForce` for P rules, R7's travel input, no month-end dates, and R2 run alone (check 4).
- F6 / A2: policies have no status (decision 1); `unknown-product` is a record only; SPEC.md, ADR 0011 and ADR 0001 are amended.
- F7 / A5: the month heuristic is deferred to S2c (out of scope).
- F8 / A5: the sources test comes first; `types.check.ts` has a positive fixture; tasks are serial; L1 moves into task 1.
- F-small: precedent is required on P rules; table keys are tied to ids; the extract gets a corrected intro and separate label and precedent sections.
- A2: one current version per id; non-empty antigens; manufacturer recorded per label.
- A3: exact L2/L3 URL, section and revision; a named precedent per P rule (F4 unverified); a label reference for `MMR-II`; R4's longer gap kept as a separate interpretation.

## Verification

**PR 1**, run at `fcf842b` by an independent verifier. Rows marked **fixed** failed there and were fixed afterwards.

| # | Check | Commands | Output (trimmed) | Pass/Fail |
| --- | --- | --- | --- | --- |
| 1 | Positive and negative type fixtures | `pnpm typecheck`; remove each expected-error directive in a scratch copy | Baseline exit 0. Exposing the nine invalid cases gave nine errors (missing approval, basis, role or date; missing silence or precedent; proposed approval; wrong id under the table key; readonly assignment). | Pass |
| 2 | Verbatim extract quote | `vitest run test/knowledge/sources.test.ts`; change R2's quote | Exit 1, Q5 quote mismatch. | Pass |
| 2 | Threshold inside a cited quote | Same; shorten R2's quote to end at "at least" | Exit 1, `['R2: 4 weeks']`. | Pass |
| 2 | Unique ids | Same; set the product id to `R2` | Exit 1, 11 unique ids for 12 records. | Pass |
| 3 | Status, scope, silence and precedent links | `vitest run` rules and sources tests; change R1's scope, expose the proposed-approval fixture | Seven approved and four proposed rules with the specified scope; wrong scope and proposed approval both fail. Source review found a P3 citation gap and no evidence in F4. | Pass for structure; sources **fixed** (F4) |
| 4 | Pair coverage, shape and assertions | `pnpm typecheck`; `vitest run test/knowledge/rules.test.ts`; mutate one condition at a time | Removing R1 failed TS1360; two-day delta, month-end, wrong citation and equal outcomes each failed. Giving R1 flag outcomes still compiled and passed. | Fail → **fixed** (F2): R1 with flag outcomes is now a compile error in `types.check.ts` |
| 9 | Clean install and checks | `pnpm install --frozen-lockfile && pnpm check` | Exit 0; 14 files, 52 tests. | Pass |
| 9 | Byte-identical assessment | `pnpm cli assess hard-01` on `main` and `fcf842b`, `cmp` and SHA-256 | Both 2,303 bytes, SHA-256 `b736bba2…c10`; a scratch control with a 52-day minimum differed. | Pass |
| History | Red assertions and commit order | `git log --reverse --name-only c64f40c..fcf842b`; the Tasks table | Each task records its red and lands with its implementation. | Pass |

Source defects: 1 (outcome kind) and 2 (R6 has no planned product) **fixed** in F2; 3 (F4 has no evidence) and 4 (P3's varicella half has no citation) **fixed** in F4. The verifier compared every R and P rule with its source and found no wrong number.

**PR 2**, run at `efe3867` by an independent verifier, with synthetic scratch cases and request-hash-matched replay pointers. Every assessment command exited 0. The row marked **fixed** failed there and was fixed afterwards.

| # | Check | Commands | Output (trimmed) | Pass/Fail |
| --- | --- | --- | --- | --- |
| 5 | Whole-token alias matching | `pnpm cli assess <case> --cases "$scratch/cases"` for `accepted`, `partial`, `suffix` and `tetra` | `MMR M-M-R II 11 Feb 2025` gives `assessed`, product `M-M-R II` v1, reading `2025-02-11`. `M-M-R`, `M-M-R IIb` and `Priorix-Tetra` each give `entry_unreadable` on `S1-L1`. | Pass |
| 5 | Proposed alias identity | `pnpm test test/knowledge/products.test.ts` | The matcher returns `alias:MMR-II` v1 with status `proposed` and product `M-M-R II` v1. | Pass |
| 6 | Pointed entries that must escalate | `pnpm cli assess <case> --cases "$scratch/cases"` for `var-upper`, `var-label` and `proposed` | Pointed `VAR VARIVAX 11 Feb 2025`, `VAR Varivax 11 Feb 2025` and `MMR MMR-II 03/04/2025` each give `escalated/entry_unreadable` on `S1-L1`. Mixed-case `Varivax` exercises the antigen guard with the approved alias. | Pass |
| 6 | Unpointed proposed alias | `pnpm cli assess gap --cases "$scratch/cases"` | With only the first dose pointed, the date-free second line `MMR-II given` gives `escalated/coverage_gap` on `S1-L2`. | Pass |
| 7 | Label quotes, alias evidence and non-empty antigens | `pnpm test` on the products, sources and policies tests; `pnpm typecheck`; source pages and SPL XML | 10 focused tests passed. The positive fixture compiled and the empty-tuple expected-error directive was used. Both §1 quotes matched verbatim. SNOMED CT `871831003` and `871919004` are active in the International Edition 2026-07-01 with the recorded content. The L2 and L3 dates were shown without naming the date field. | Pass; date labels **fixed** (F7) |
| 8 | Policy question, answers and record | `pnpm test test/knowledge/policies.test.ts`; the exported policies with `hard-01`'s readings | `conflicting-date` v1 asks "Booklet line 4 reads 03/04/2025. Is it 4 March or 3 April? Is there another date on that page that shows the format?" Answers are `2025-03-04`, `2025-04-03` and "I don't know" with `needs_review`. `unknown-product` v1 has key, trigger `unmapped product`, source and effect `unsupported`. | Pass |
| 9 | Frozen install and full check | `pnpm install --frozen-lockfile && pnpm check` | Exit 0; 15 files, 62 tests. | Pass |
| 9 | Byte-identical assessment | `pnpm cli assess hard-01` on the branch and `main`; `cmp`, `wc -c`, SHA-256 | `cmp` exit 0; both 2,303 bytes, SHA-256 `b736bba2…c10`. | Pass |
| History | Red assertions and commit order | Tasks rows 5–6; `git log --reverse --name-only main..HEAD` | Each task records its red and lands with its implementation. | Pass |

Source defect: the L2 and L3 archive publication dates sat beside the SPL versions without naming the field; the SPL effective dates differ (2025-11-07 and 2026-08-06). **Fixed** in F7: both dates are given as named fields.

## Code review

**PR 1**, reviewing `main...fcf842b`. Verdict: **APPROVE WITH CHANGES → fixed.** There were four important findings and no critical ones; all were fixed in this PR.

- 1, R2's 27-day pair contradicts P2 under invariant 6: an approved pair states its rule judged alone, and QUESTIONS.md records that S2b adds the 24–27 day `needs_review` case as a new test (F1).
- 2, R5 and R6 flags can't be computed and mean two things: pairs are typed per rule kind, R5 decides `mmrvAllowed`, R6 raises `consentFlag`, and both name the planned vaccine and dose (F2).
- 3, rules don't say which vaccine they judge: `antigens` on R2, R3, R4, R7, P3 and P4, and the engine reads R2's scope, so R2 never judges varicella (F3).
- 4, P3's precedent doesn't cover varicella: P3 cites F3 (MMR) and F5 (Pink Book varicella); F4 now quotes the ACIP recommendation and the Pink Book (F4).

Accepted deviations: the pair type is mapped per rule; each rule has its own parameter shape; precedent rows are checked for verbatim text, not for content; the F1 quote is split into fragments.

**PR 2**, reviewing `main...efe3867`. Verdict: **REQUEST CHANGES → fixed.** There were two important findings and no critical ones; both were fixed in this PR.

- 1, a line naming a product twice collapsed into one dose: the matcher returns one alias per mention, so the exactly-one-product check makes such a line `entry_unreadable`; overlaps and ties still escalate (F5).
- 2, a product key with a missing version compiled and resolved to v1: `ProductKey` is the union of the table's own keys, with a negative compile fixture (F6).
- Review notes: L1's manufacturer is now its label line, and QUESTIONS.md says the date question lists readings in chronological order (F7).

Accepted deviations: `PRIORIX` is no longer exported; alias ids carry an `alias:` prefix so ids stay unique; the evaluated antigens come from R2; the old single-token product test is replaced by the alias tests, which keep the Priorix-Tetra case.
