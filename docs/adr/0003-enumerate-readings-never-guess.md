# 0003. Enumerate every reading of uncertain facts; escalate when verdicts differ

- **Status:** Accepted
- **Date:** 2026-12-17
- **Invariants touched:** 3, 6, 9

## Context

Overseas records contain facts with more than one valid reading: `03/04/2025` is 3 April or 4 March. Proposed rules (NCIS silent) and proposed brand mappings are also "maybe" facts. Most ambiguity doesn't matter: both readings often give the same verdict, and asking the nurse about it anyway wastes their time. Sometimes it decides everything (the brief's hard case).

## Decision

Code builds one **dimension** per uncertain fact:
- each ambiguous date;
- each proposed mapping (applies / doesn't apply);
- each proposed rule (in force / not in force).

It evaluates the rules in every combination (a **world**) and, for each dose and antigen:

- **All worlds agree:** that verdict stands.
- **They disagree:** the result is `needs_review`, listing the dimensions that change it on their own (`splitBy`).

The question asked is the ambiguous fact that splits the most verdicts. An answer narrows that dimension and the case reruns, with no model call. For the catch-up plan, if dose counts agree but the earliest date differs, the latest date is shown, because it is valid in every world.

## Alternatives considered

- **Pick the most likely reading (by country convention or model judgment).** This is a guess, and the costly kind: wrong and confident.
- **Ask about every ambiguous fact.** Safe, but it floods the nurse with questions that don't change anything.
- **Probabilistic scoring.** It needs calibrated probabilities we don't have, and it's hard to explain to a medical lead.

## Consequences

- One mechanism covers ambiguous dates, proposed rules and proposed mappings.
- The number of worlds grows exponentially. It is capped (4096 today); above the cap the whole case escalates. Real cases have few ambiguous facts.
- Property tests: any settled verdict must hold when each ambiguous fact is pinned to any of its readings, and when proposed rules are dropped or approved.
- Research found no published immunisation engine that handles ambiguous input like this. It's the part of the design to demonstrate.
