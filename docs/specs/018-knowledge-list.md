# 018. Every rule and name in one list, and what a proposed rule would do

- **Issue:** none (owner request, 2026-12-20) · **Critical:** no (display only; no verdict changes) · **Invariants:** 2 · **ADRs:** 0004, 0006, 0011
- **Approved:** owner, 2026-12-20 ("Yes fix them"), with the recommended choices below.

The operations view's card for a proposed rule shows only `P4 v1`: a reader can't tell what the schedule is silent on or what the rule would decide. And no screen lists the knowledge base, so its versions and statuses live only in code.

## Decisions for the human

1. **Where the list lives.** (a) A section of the operations view; (b) its own page. *Recommend (a):* the operations payload already counts the cases each proposed item holds, and an approval made there updates the list at once.
2. **What a proposed rule says it would do.** (a) A one-line `proposes`, worded from its `QUESTIONS.md` entry; (b) only its silence. *Recommend (a):* the silence asks the question, the proposal answers it; the wording restates the rule's own numbers, checked by a test, so no new clinical fact enters.

## Outcome and checks

A reader sees, on the operations view, every rule, product, name and policy with its version, status and basis, and what each proposed rule would decide.

| # | Acceptance check |
| --- | --- |
| 1 | The operations payload lists every knowledge item once (12 rules, 3 products, 6 names, 3 policies) with its version, kind, status, note and the cases it holds; approved items hold none; P4 holds 34; `alias:Prioriks` is marked as the model's. |
| 2 | Each proposed rule's `proposes` names every threshold it carries (days, months, the rules its grace covers). |
| 3 | A proposed rule's card on the operations view shows its silence and its proposal; the Knowledge section shows each item, and every value on it is the payload's (invariant 2). |

## Plan

- **Approach:** `knowledgeList()` in `src/server/ops.ts` maps the rules, products, aliases and policies tables to rows, adding the held count from the payload's own `held`. The view renders the rule card's note from that list and adds a Knowledge section.
- **Reuse:** the existing tables, `Fact` paths, the shadcn table styles already in the view.
- **New dependencies:** none.
- **Out of scope:** approving rules on the screen (spec 009 keeps them with the medical lead); precedent quotes on screen (they stay in `docs/ncis-extract.md`, cited by id).

## Tasks

| # | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- |
| 1 | `proposes` on every proposed rule, naming its thresholds | A | `.toMatch() expects to receive a string, but got undefined` | [x] |
| 2 | The payload's knowledge list (check 1) | A | `TypeError: Cannot read properties of undefined (reading 'map')` | [x] |
| 3 | Rule card note and Knowledge section (check 3) | B | | [ ] |

## Spec review

## Verification

## Code review
