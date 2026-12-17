# 0006. Proposed rules and mappings can only escalate

- **Status:** Accepted
- **Date:** 2026-12-17
- **Invariants touched:** 3, 6

## Context

The NCIS is silent on things every overseas case touches:
- spacing between different live vaccines;
- grace periods;
- a general minimum valid age.

Other guidance (US CDC, UK) takes positions on them, but those are not the NCIS. The clinic's medical lead must approve each one. Until they do, the system must still be useful without pretending.

## Decision

Every rule and product mapping has a status. Only `approved` items can decide a verdict. A `proposed` item is evaluated both ways (ADR 0002): if it would change a dose's verdict, that dose is `needs_review`, with a flag naming the item and its external precedent. It never makes a dose count or not count by itself. Approval records the approver, the date and the basis (an NCIS quote, an MOH statement or clinic policy); how it is recorded and applied is in ADR 0011.

## Alternatives considered

- **Flag only, keep the verdict from approved rules.** This silently picks the lenient reading.
- **Treat proposed rules as approved until rejected.** This silently picks the strict reading, and a rule enters the system without review.

## Consequences

- Before approvals, more cases are `needs_review`. That cost is visible and measurable, and it sizes the value of each approval in the operations view.
- An approved item without a basis and approver doesn't compile (ADR 0011).
