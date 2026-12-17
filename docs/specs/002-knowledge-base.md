# 002. Knowledge base as typed modules

- **Issue:** #3 · **Critical:** yes · **Invariants:** 2, 6, 9 · **ADRs:** 0002, 0004, 0005, 0006, 0011
- **Approved:**

## Decisions for the human

1. **What the two investigation policies carry.** (a) A key `{ id, version }`, a trigger, a cited source (SPEC/ADR section) and what code does, with no approval status; (b) the same approval model as rules. **Recommend (a):** a policy only asks a question or escalates; it can never make a dose count, so invariant 6 has nothing to gate, and an approval would be ceremony.
2. **The S1 month-name false positive** ("May" in a name or header is a coverage gap). (a) Fix it here: a month word counts only next to a day or year number (`3rd April`, `May 2025`, `5 Mar 25`); (b) leave it for S2c. **Recommend (a):** about five lines in `dates.ts`; S1's coverage tests still hold, and a month word with no number can't date a dose, while a product token still flags the line.
3. **One PR or two.** The estimate is about 420 changed lines excluding quotes (types 40, rules 80, products and aliases 60, policies 35, dates 5, tests 200). (a) Two PRs on this spec: **PR 1** tasks 1–3 (types, rules, quote check); **PR 2** tasks 4–6 (products, aliases, policies, month fix); (b) one PR. **Recommend (a):** each is reviewable alone, and the rules (the critical part) get their own review.

## Outcome and checks

R1–R7, P1–P4, the demo products, their aliases and two investigation policies exist as typed, sourced, versioned, readonly data that S2b's engine consumes; the S1 behaviour and tests stay green.

| # | Acceptance check (command or observable behaviour) |
| --- | --- |
| 1 | **Typed status.** In `test/knowledge/types.test.ts`, each of these is a `@ts-expect-error` that `pnpm typecheck` enforces: an approved item without `approval`, or whose approval lacks basis, role or date; a proposed item without a `silence` note, or with an `approval`. |
| 2 | **Typed links, keys, readonly.** Same file: an alias whose `product` is `{ id: 'Priorix', version: 2 }` or an unknown id, a product antigen outside `Antigen`, and assigning `R2.minIntervalDays` are compile errors. |
| 3 | **Sources.** `test/knowledge/sources.test.ts`: every `{ id, version }` across rules, products, aliases and policies is unique, and every quote of an approved item appears verbatim inside the quoted text of the row its `ref` names in `docs/ncis-extract.md` (Q1–Q11, plus new label rows L1–L3). An approved alias appears, ignoring case, as a word in its product's quote (`Priorix` in "PRIORIX is a vaccine…"). |
| 4 | **Content.** R1–R7 are `approved`, each citing its NCIS or MOH ref as in SPEC.md; P1–P4 are `proposed`, with an "NCIS silent" note and the precedent from QUESTIONS.md. Products Priorix, M-M-R II and VARIVAX are approved with label quotes. Aliases each carry their own status: `Priorix`, `M-M-R II`, `Varivax` approved; `MMR-II` proposed with "Label silent" (it is not in the M-M-R II label; for `ops-approve-01`). An unlisted name (`Priorix-Tetra`) resolves to nothing. |
| 5 | **Boundary pairs.** `test/knowledge/rule-examples.ts` holds one pair per rule, typed `satisfies Record<RuleId, BoundaryPair>`, so a missing rule is a compile error. Each pair is two dated cases one day apart at the rule's threshold, citing the rule's ref, with different expected outcomes. R2's pair (27 vs 28 days, Q5) runs through `assess` now; S2b runs the rest. |
| 6 | **Policies.** `conflicting-date v1` builds hard-01's question from the line and its readings, in date order: "Booklet line 4 reads 03/04/2025. Is it 4 March or 3 April? Is there another date on that page that shows the format?" (USERS.md's wording with a fixed order), with answers = each reading + "I don't know" (stays `needs_review`). `unknown-product v1` makes the entry `unsupported` with the reason naming the token. |
| 7 | **Month fix (if 2a).** An unpointed `Name: May Tan` or `Clinic: May` is not a coverage gap; S1's `3rd April`, `2nd June` and `5 Mar 25` lines still are. |
| 8 | `pnpm check` passes; `pnpm cli assess hard-01` output is byte-identical to `main`. |

## Plan

- **Types** (`src/types.ts`, extending S1's shapes). `KnowledgeItem` is a discriminated union on `status`: `approved` needs `source` and `approval` (S1's `Approval`); `proposed` needs `silence: \`NCIS silent: ${string}\` | \`Label silent: ${string}\`` and an optional `precedent`, and `approval?: never`. `Source` gains `ref` (`'Q1'…'Q11' | 'L1'`, with `'L2' | 'L3'` added in task 4) and `quote` becomes `quotes: readonly [string, ...string[]]` (R1 needs two). `Antigen` adds `'varicella'`.
- **Tables.** Each module exports one `as const satisfies Readonly<Record<Id, Item>>` table, so literal keys flow into link types: `ProductKey = (typeof PRODUCTS)[keyof typeof PRODUCTS]['key']`; an alias's `product: ProductKey`. Rule parameters are numbers in the source's unit (`minIntervalDays: 28` for "4 weeks", `intervalMonths: 3`); month arithmetic stays with S2b (CDSi month-end).
- **Boundary pairs** (one day either side): R1 dose 1 due on the first birthday vs the day before; R2 27/28 days; R3 dose 2 planned 3 months after dose 1 vs one day earlier (under 13); R4 27/28 days (13–17); R5 MMRV the day before the 13th birthday vs on it; R6 MMRV dose 1 at 47 vs 48 months (flag vs none); R7 a dose the day before the first birthday vs on it (series still needs two vs R7 not applied); P1 27/28 days between live vaccines; P2 23/24 days against 28 with a 4-day grace; P3 the day before the first birthday vs on it; P4 27/28 days under 13. The age readings are assumptions in QUESTIONS.md.
- **Products.** Antigens cite the US label's "Indications and usage" sentence (DailyMed/FDA). SNOMED CT "contains only" codes, checked on 2026-12-17 against the International Edition 2026-07-01 via a public FHIR terminology server: `871831003` (measles, mumps and rubella antigens only) for Priorix and M-M-R II; `871919004` (varicella-zoster antigen only) for VARIVAX. Alias ids are `alias:<text>` (`alias:Priorix`), so they never collide with product ids. Matching stays S1's whitespace-delimited exact token, now over **approved** aliases; proposed aliases are listed for S2b's worlds and still flag coverage.
- **Policies** (`src/knowledge/policies.ts`): a union on `trigger`; the question is a function of typed readings, so no placeholder can ship unfilled. Agent tool sequencing is S3.
- **Reuse:** TypeScript `as const`, `satisfies`, literal and template-literal types, mapped types (`Record<RuleId, …>`), `Readonly`; `@ts-expect-error` checked by `tsc` for compile-time checks; `node:fs` to read the extract; `Intl.DateTimeFormat` (en-GB, UTC) for the question's dates. **Hand-written:** the extract-row parser (~10 lines), because no package parses a Markdown table row we own.
- **New dependencies:** none.
- **Out of scope:** wiring R1, R3–R7, P1–P4, aliases or policies into the engine; approval records as engine inputs; the why-trace (all S2b); `routine-01`'s fixture (S2c); CVX/ATC codes; the corruption script (S5a).

## Tasks

Test-first; tasks in a group touch disjoint files; each commit is at green and passes `pnpm check`.

| # | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- |
| 1 | `src/types.ts` status union, `Source.ref`/`quotes`, `varicella`; migrate R2 and Priorix; `test/knowledge/types.test.ts` (checks 1, 2 for rules) | 0 | | [ ] |
| 2 | `src/knowledge/rules.ts` R1, R3–R7, P1–P4; `test/knowledge/rule-examples.ts` + `rules.test.ts` (checks 4 rules, 5) | A | | [ ] |
| 3 | `docs/ncis-extract.md` row L1 (Priorix); `test/knowledge/sources.test.ts` (check 3 for rules and Priorix) | B | | [ ] |
| 4 | `src/knowledge/products.ts` M-M-R II, VARIVAX, aliases, SNOMED codes; `L2`/`L3` in `src/types.ts` and the extract; `products.test.ts`, `types.test.ts`, `sources.test.ts` (checks 2 links, 3, 4) | C | | [ ] |
| 5 | `src/knowledge/policies.ts`, `policies.test.ts`; policies in `sources.test.ts` uniqueness (check 6) | D | | [ ] |
| 6 | `src/data/dates.ts` month adjacency; `test/decide/verify.test.ts` (check 7) | C | | [ ] |

Groups run in order 0 → A → B (PR 1) → C → D (PR 2); 4 and 6 run in parallel. Checks: 8. Tasks: 6.

## Spec review

## Verification

## Code review
