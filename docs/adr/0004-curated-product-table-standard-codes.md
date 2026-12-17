# 0004. A curated product table keyed to standard codes

- **Status:** Accepted
- **Date:** 2026-12-17
- **Invariants touched:** 1, 6

## Context

Booklets name products in many ways: international brands (Priorix, M-M-R II, Varivax), regional brands, generic local-language terms ("triple viral", "campak") and abbreviations ("MR"). The candidate standards each cover only part of this:
- **CDC CVX:** US-centric. Its MMR vaccine group also absorbs measles-only and MR codes, which would wrongly give mumps credit.
- **SNOMED CT:** exact "contains only these antigens" concepts, but international brands appear only in national extensions.
- **WHO ATC:** vaccine type only.
- **WHO prequalified-vaccines list:** the only machine-readable multinational brand list, but still a draft and limited to prequalified products.

Every real system examined pairs a local curated list with these generic codes.

## Decision

A curated product table (typed module) is the source of truth for mapping products to antigens. Each product records:
- name, aliases and manufacturer;
- antigens;
- status (approved or proposed), source and approver;
- a SNOMED CT "contains only" code where one exists. Mapping CVX, ATC and WHO prequalification codes is designed, not built.

Each alias has its own status, so a regional or abbreviated alias doesn't inherit its product's approval. Alias matching uses whole words, so "MR" never matches "Mr". Short aliases only count inside a span the model pointed at as a dose entry. New regional products start as `proposed`.

## Alternatives considered

- **Use CVX vaccine groups directly.** Their coarse grouping gives wrong antigen credit for measles-only and MR doses.
- **Use SNOMED CT alone.** No coverage of the regional brands that are the hard cases.
- **A model-only mapping.** Untraceable, and it breaks ADR 0001.

## Consequences

- Approving a mapping is an approval record with a named approver role, and it reruns the affected cases (ADR 0011, demo scene 3).
- The table needs an owner. Unverified product names stay proposed until checked against a primary source.
