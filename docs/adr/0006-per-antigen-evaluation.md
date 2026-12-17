# 0006. Evaluate per antigen, display per vaccine

- **Status:** Proposed (awaiting confirmation, see QUESTIONS.md)
- **Date:** 2026-12-17
- **Invariants touched:** 1

## Context

The NCIS speaks of MMR, VAR and MMRV. Overseas records often show measles-only or measles-rubella (MR) doses. A child from an MR-only schedule may have two valid measles doses and no mumps protection.

## Decision

Evaluate each antigen (measles, mumps, rubella, varicella) separately. A dose counts only toward the antigens its product contains. The UI groups the results back as "MMR" and "Varicella" and says when the antigens disagree ("measles complete, mumps 0 of 2"). This matches how CDSi evaluates combination vaccines.

## Alternatives considered

- **Evaluate per vaccine (MMR as one series).** Simpler, but it either over-credits MR doses or has to invent rules for partial products.

## Consequences

- Correct credit for partial products, and a clear catch-up plan when antigens disagree.
- Slightly more output to display, so the UI must group it.
