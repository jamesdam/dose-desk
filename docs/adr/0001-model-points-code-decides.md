# 0001. The model points at evidence; code reads it and decides

- **Status:** Accepted
- **Date:** 2026-12-17
- **Invariants touched:** 1, 2, 3, 6

## Context

The hard part of the job is investigation: foreign booklets, local brand names, ambiguous dates and disagreeing sources. A language model is good at that. But a dosing-related verdict must be traceable, repeatable and controlled by approved rules, and a language model is none of those. "The model extracts the facts, code decides" isn't enough on its own: if the model writes `2025-04-03` when the booklet says `03/04/2025`, it has already decided the verdict.

## Decision

The model never supplies a value that the verdict uses. It **points**:

- **Dose entries.** "This span of source S1 is a dose entry." Code checks that the span appears verbatim, then parses the date from it, keeping every valid reading (ADR 0002).
- **Possible duplicates.** "These two entries may be the same dose." This is a proposal that a person confirms (invariant 5).
- **Product names.** "This product name is probably X." A proposed mapping can only raise a flag (ADR 0006).
- **Questions and explanations.** The model drafts the explanation, which is displayed as text and never parsed. *Amended (spec 002):* the question for a date split is worded by the investigation policy in code, so a rerun needs no model call; the model may only add commentary.

A code-side **coverage check** catches dropped entries. Every date-like token in a source must be covered by an entry or explicitly dismissed with a reason shown to the nurse; otherwise the case is `needs_review`.

## Alternatives considered

- **Model outputs structured facts (dates, antigens).** Simpler, but the model's reading of an ambiguous date becomes a silent guess, which breaks invariant 3.
- **Native citation features of model APIs.** They guarantee verbatim quotes, but cite at sentence level (too coarse to isolate a date in a booklet line) and can't be combined with schema-constrained output. Worth revisiting as a second provenance check.
- **No model at all (rules on structured input).** This is the baseline variant in the evaluation. It can't read free text, which is exactly where the hard cases are.

## Consequences

- Invariant 1 is testable: swap the model's claimed dates and verdicts for other values, and the assessment must be byte-identical.
- What can't be checked mechanically: the model **linking the wrong entries** as the same dose. Links are shown to the nurse as visible, editable choices, and a link that changes a verdict appears in "check this".
- The model's tool schemas carry spans and ids, never patient data (ADR 0007).
