# Dose Desk: specification

> An MVP built as a forward-deployed engineering exercise. All patient data is synthetic. Nothing here is medical advice.

## Problem

Clinic nurses in Singapore must check overseas childhood vaccination records against the National Childhood Immunisation Schedule (NCIS), work out which doses count, plan catch-up doses and prepare the record for the National Immunisation Registry (NIR). The records are messy: foreign booklets, local brand names, mixed date formats, and evidence that disagrees. Easy cases are quick; hard ones wait for a senior nurse. See [brief.md](brief.md) for the customer, the people and the demo, and [USERS.md](USERS.md) for who uses it.

Dose Desk: an agent investigates the evidence, deterministic and versioned rules decide what counts, and the nurse decides what to do.

## Scope

**Vaccines:** measles-mumps-rubella (MMR, including MMRV) and varicella (VAR) only. Results are computed per antigen (measles, mumps, rubella, varicella) and grouped back for display, so a measles-only or MR dose counts only toward the antigens it contains.

**Rules source:** NCIS, updated 12 October 2026 ([PDF](https://isomer-user-content.by.gov.sg/18/34009f97-7100-4624-8eba-89fd5a2b4e3d/NCIS_October%202026.pdf)). Verbatim quotes with page references are in [ncis-extract.md](ncis-extract.md). Every rule cites its source. Where the source is silent, the rule has status `proposed` and is listed in [QUESTIONS.md](../QUESTIONS.md).

| ID | Rule | Source | Status |
| --- | --- | --- | --- |
| R1 | Routine: dose 1 separate MMR and VAR at 12 months; dose 2 combined MMRV at 15 months. Used for planning, not for validity. | NCIS p1 table; p3 (Q1, Q4) | approved |
| R2 | Catch-up MMR: 2 doses at least 4 weeks apart. | NCIS p3 (Q5) | approved |
| R3 | Catch-up varicella, under 13 years: 2 doses 3 months apart. | NCIS p3 (Q6) | approved |
| R4 | Catch-up varicella, 13–17 years: 2 doses 4–8 weeks apart. | NCIS p3 (Q7) | approved |
| R5 | MMRV maximum age 12 years; separate MMR and/or VAR at 13–17. | NCIS p3 (Q9) | approved |
| R6 | Separate MMR and VAR recommended for dose 1. MMRV as dose 1 at 12–47 months carries a higher febrile seizure risk; clinical advice and consent are needed. Raised as a plan flag. | NCIS p3 (Q10) | approved |
| R7 | An MMR dose given at 6–11 months (e.g. before travel) does not replace the two-dose series. | MOH parliamentary answer, 25 Feb 2026 (link to be added) | approved |
| P1 | Two different live vaccines not given on the same day must be spaced apart. | NCIS silent | proposed |
| P2 | A grace period on minimum ages or intervals. | NCIS silent | proposed |
| P3 | A minimum age for a dose to count (beyond R7: varicella, MMR before 6 months, the exact boundary). | NCIS silent | proposed |

Interpretations made in R3 and R4 (that "apart" means "at least", and that catch-up intervals apply to all overseas doses) are open questions in QUESTIONS.md.

**Out of scope:**
- Diphtheria, which is next.
- Contraindication screening.
- A live connection to the NIR or a clinic system; registry submission is a prepared draft.
- Automatic patient merging.
- Photos or OCR of real images; booklets are synthetic text records.
- Local model deployment.

## Invariants

Each invariant has an automated test under `test/invariants/`, named in brackets.

1. **Code decides the verdict.** Assessment status (`counts`, `does_not_count`, `needs_review`, `unsupported`) and all dates come only from deterministic code. The model points at evidence: it says which source text is a dose entry and which entries may be the same dose. Code reads that text itself. Dates are parsed from the source span, never taken from the model, and a span that isn't verbatim in the source is rejected. Brand-to-vaccine mapping comes only from the knowledge base. *Test:* replacing the model's narrative, claimed dates and claimed verdicts with other values cannot change the verdict. `[verdict-ignores-model-claims]`
2. **Every displayed fact cites a source record id** and a text span. Facts without one are not shown. `[fact-requires-source]`
3. **Never guess.** If an ambiguous fact would change the verdict, the result is `needs_review` plus a targeted question. *Mechanism:* code evaluates every reading of every ambiguous fact. If the verdicts differ, the dose needs review, and the question targets the fact that splits the most verdicts. `[ambiguity-escalates]`
4. **A parent's recollection is a lead,** never recorded as a dose. `[recollection-not-dose]`
5. **No automatic patient merge.** Possible matches require a person's confirmation. `[no-auto-merge]`
6. **Only `approved` rules affect verdicts.** A `proposed` rule (or brand mapping) only raises a flag. If applying it would change a dose's verdict, that dose becomes `needs_review`, never `counts` or `does_not_count`. Each rule records source and section, version, status and approver. `[proposed-only-flags]`
7. **The model never sees patient names or IDs.** They are masked before any model call by three blocking steps:
   1. Exact removal of the case's known identity values.
   2. Pattern removal for ID formats, with checksum.
   3. A leak scan on the final prompt.

   *Test:* scan every logged prompt. `[prompts-masked]`
8. **The agent can never read ground truth.** It is kept in `data/expected/`, which runtime code never loads. `[no-ground-truth-access]`
9. **Same evidence + same rule version → same verdict,** byte for byte. `[deterministic]`
10. **The agent has a step budget** (max N tool calls), then escalates. `[step-budget]`
11. **Every run is logged:** inputs, tool calls and results, rule version, model, verdict, latency and cost. `[run-logged]`
12. **The demo runs with no API key,** using recorded model responses (replay mode). A missing recording is an error, never a silent live call. Everything a viewer can change live (answers, approvals, switching a source on or off) happens after the model step. `[replay-no-key]`

## Principles

- The model investigates and explains; code decides.
- When in doubt, escalate. "Unresolved" is a valid outcome.
- Fix at the lowest layer: data → rules → workflow → prompt → model.
- Build only what tells the story; the rest is documented as "designed, not built".
- Every number on screen traces to rows in the data.
- Boring tools; code a human can explain line by line.
- Show limits in the product, not only in the README.

## Non-goals

- Clinical advice, contraindication screening or any decision on what to give. Dose Desk drafts; the nurse decides.
- Replacing the clinic system or the NIR.
- General vaccine coverage beyond MMR/MMRV and varicella in this MVP.
- Learning rules from data. Rules come from cited sources and are approved by a person.
- Production security, multi-tenancy or deployment.

## Architecture

- **Data layer (code only).** One adapter per source type (booklet text, earlier-clinic record, parent statement, NIR extract) maps it to a common evidence format. Normalisation covers:
  - **Dates:** every valid reading is kept, never one picked. Two-digit years are rejected.
  - **Brand → vaccine components:** whole-word alias matching.
  - **Language terms.**

  Duplicate detection proposes, never merges. Conflicts are preserved, not overwritten.
- **Knowledge.** Typed TypeScript modules. Every item has source, version and status. There are three kinds:
  - **Structural:** vaccines, antigens, products, brands and aliases. Products carry standard codes where they exist (CDC CVX, SNOMED CT, WHO ATC, WHO prequalification ID). A test checks each product's antigens against its codes.
  - **Decision rules:** the NCIS rules above. They use the vocabulary of the US CDC Clinical Decision Support for Immunization (CDSi) model: absolute minimum age, minimum age, minimum interval, live-virus conflict, and grace set per rule. This lets them be compared against its public test cases.
  - **Investigation policies:** for example, "conflicting administration date": symptoms, possible causes, permitted actions, and what it blocks.
- **Agent.** Chooses among a fixed set of tools: `getPatientRecords`, `readBooklet`, `resolveAlias`, `findPossibleDuplicates`, `compareEvidence`, `evaluateSchedule`, `requestClarification`, `escalate`. The tool-call budget is bounded. Code enforces mandatory checks: span verification, a coverage check that every date in a source is accounted for, and evaluation by code before any result is shown. The model provider is configurable.
- **Assessment.** A typed union produced by code. The UI renders dates and status from it; the model only writes the explanation.
- **Run log.** JSON lines, one file per run.

## Data

- **Synthetic only.** A seeded generator produces about 300 overseas-record cases across 20 clinics over one month. Booklet text records come in mixed languages and date formats.
- **Seeded corruption script.** It injects:
  - ambiguous dates;
  - unknown aliases;
  - duplicate entries;
  - conflicting clinic records;
  - missing lot numbers;
  - parent recollections.

  The same seed always produces the same files.
- **Identity kept apart.** Patient identity (synthetic names and IDs) is stored apart from the evidence text. It exists only to test masking.
- **Ground truth** lives in `data/expected/` and is never loaded at runtime.

## Evaluation

**Datasets:**
- (a) Rule test cases written from the NCIS text, each citing its rule.
- (b) The reproducibly corrupted record set, with ground truth held separately.
- (c) The public CDSi MMR and varicella test cases, adapted, with each Singapore deviation labelled.

**Metrics:**
- Correct verdicts.
- **Critical errors**, meaning a wrong confident verdict. This is the headline metric: target 0, and report n.
- Appropriate abstention vs needless escalation.
- Questions asked.
- Latency and cost per case.

**Variants:**
1. Rules on clean, structured records only (the existing-system baseline).
2. Agent with extraction and reconciliation but no investigation policies.
3. The full system.

## Demo scenarios

1. **Routine.** A two-year-old has just arrived with an overseas booklet. Dose Desk maps the brands, says which doses count and what is due, and cites every fact.
2. **Hard case.** The booklet, the parent and an earlier clinic disagree. One date reads as day/month or month/day, and the two readings flip whether the second measles dose counts (under vs over 4 weeks apart). Dose Desk asks one question. The user can answer it, including "I don't know", and inputs can be changed live.
3. **Operations view.** Across 20 clinics last month it shows:
   - the number of overseas-record cases;
   - time spent, with labelled assumptions;
   - exception categories;
   - which fix pays off first.

   Approving one brand mapping reruns the affected cases.
