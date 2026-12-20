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
| R2 | Catch-up MMR: 2 doses at least 4 weeks apart. Applied to planning and to past doses (the NCIS states a minimum). | NCIS p3 (Q5) | approved |
| R3 | Catch-up varicella, under 13 years: 2 doses 3 months apart. Plans the next dose, and a past dose 2 given 3 calendar months or more after dose 1 counts (v2, an approved interpretation like R4's longer gap; a shorter gap is P4). | NCIS p3 (Q6) | approved |
| R4 | Catch-up varicella, 13–17 years: 2 doses 4–8 weeks apart; 4 weeks is the minimum, and a longer gap is still valid. | NCIS p3 (Q7) | approved |
| R5 | MMRV maximum age 12 years, and for dose 2 only from 15 months; separate MMR and/or VAR at 13–17. | NCIS p3 (Q8, Q9) | approved |
| R6 | Separate MMR and VAR recommended for dose 1. MMRV as dose 1 at 12–47 months carries a higher febrile seizure risk; clinical advice and consent are needed. Raised as a plan flag. | NCIS p3 (Q10) | approved |
| R7 | An early MMR dose given at 6–11 months before travel to a country with a measles outbreak or high incidence does not replace the two-dose series: the two NCIS doses are still needed. Other doses before 12 months fall under P3. | [MOH parliamentary answer, 25 Feb 2026](https://www.moh.gov.sg/newsroom/recommendation-for-one-dose-of-mmr-vaccine-before-travel-for-infants-aged-six-to-11-months/) (Q11) | approved |
| P1 | Two different live vaccines not given on the same day must be spaced apart. | NCIS silent | proposed |
| P2 | A grace period on minimum ages or intervals. | NCIS silent | proposed |
| P3 | A minimum age for a dose to count (beyond R7: varicella, MMR before 6 months, the exact boundary). | NCIS silent | proposed |
| P4 | Whether a **past** varicella dose 2 given under 13, at least 4 weeks but less than 3 months after dose 1, still counts. | NCIS silent on past doses (R3 is a schedule) | proposed |
| P5 | Which earlier dose an interval is measured from when a dose did not count: the previous dose, counted or not (CDSi), or the last dose that counted. | NCIS silent | proposed |

Catch-up rules are applied to every overseas history. Precedent for the proposed rules (US CDC, UK) is recorded with each one, but it is not Singapore policy: only the medical lead's approval makes a proposed rule count.

**Products:** an entry whose product can't be mapped is `unsupported`, with a visible reason; it never silently becomes zero doses. If an unsupported entry could change a plan, that plan is `needs_review`.

**Out of scope:**
- Diphtheria, which is next.
- Contraindication screening.
- A live connection to the NIR or a clinic system; registry submission is a prepared draft.
- Automatic patient merging.
- Photos or OCR of real images; booklets are synthetic text records.
- Local model deployment.

## Invariants

Each invariant has an automated test, named by the tag in brackets after it.

| Invariant | Tests | Status |
| --- | --- | --- |
| 1 | [`verdict-ignores-model-claims`](../test/invariants/verdict-ignores-model-claims.test.ts) | tested |
| 2 | [`fact-requires-source`](../test/invariants/fact-requires-source.test.ts), [`screen`](../web/screen.test.tsx), [`ops`](../web/ops.test.tsx) | tested |
| 3 | [`ambiguity-escalates`](../test/invariants/ambiguity-escalates.test.ts), [`property`](../test/invariants/ambiguity-escalates.property.test.ts) | tested |
| 4 | [`recollection-not-dose`](../test/invariants/recollection-not-dose.test.ts) | tested |
| 5 | [`no-auto-merge`](../test/invariants/no-auto-merge.test.ts) | tested |
| 6 | [`proposed-only-flags`](../test/invariants/proposed-only-flags.test.ts), [`property`](../test/invariants/proposed-only-flags.property.test.ts) | tested |
| 7 | [`prompts-masked`](../test/invariants/prompts-masked.test.ts), [`responses-scanned`](../test/invariants/responses-scanned.test.ts), [`source-scanned`](../test/invariants/source-scanned.test.ts) | tested |
| 8 | [`no-ground-truth-access`](../test/invariants/no-ground-truth-access.test.ts), [`evals-guard`](../test/evals-guard.test.ts), [`web-guard`](../test/web-guard.test.ts); CI greps `src` and `web` too | tested |
| 9 | [`deterministic`](../test/invariants/deterministic.test.ts), [`property`](../test/invariants/deterministic.property.test.ts) | tested |
| 10 | [`step-budget`](../test/invariants/step-budget.test.ts) | tested |
| 11 | [`run-logged`](../test/invariants/run-logged.test.ts) | tested |
| 12 | [`replay-no-key`](../test/invariants/replay-no-key.test.ts), [`demo`](../test/demo.test.ts) | tested; switching a source on or off is designed but not built ([README](../README.md#designed-but-not-built)) |

1. **Code decides the verdict.** Assessment status (`counts`, `does_not_count`, `extraneous`, `needs_review`, `unsupported`) and all dates come only from deterministic code. The model points at evidence: it says which source text is a dose entry and which entries may be the same dose. Code reads that text itself. Dates are parsed from the source span, never taken from the model, and a span that isn't verbatim in the source, or that doesn't cover a whole entry, is rejected (so `Priorix` cut out of `Priorix-Tetra` can't change the antigens). Brand-to-vaccine mapping comes only from the knowledge base. *Test:* replacing the model's narrative, claimed dates and claimed verdicts with other values cannot change the verdict. `[verdict-ignores-model-claims]`
2. **Every displayed fact cites its source.** Evidence facts cite a record id and text span; rule-derived values cite the rule id and version and the inputs they came from. The assessment carries these as a why-trace of references (ADR 0011). Facts without one are not shown. The model's explanation is shown as labelled commentary, never as a fact. `[fact-requires-source]`
3. **Never guess.** If an ambiguous fact would change the verdict, the result is `needs_review` plus a targeted question. *Mechanism:* code evaluates every reading of every ambiguous fact. If the verdicts differ, the dose needs review, and the question targets the fact that splits the most verdicts. `[ambiguity-escalates]`
4. **A parent's recollection is a lead,** never recorded as a dose. `[recollection-not-dose]`
5. **No automatic patient merge.** Possible matches require a person's confirmation. `[no-auto-merge]`
6. **Only `approved` rules affect verdicts.** A `proposed` rule (or brand mapping) only raises a flag. If applying it would change a dose's verdict, that dose becomes `needs_review`, never `counts` or `does_not_count`. Each rule records source and section, version, status and approver. A proposed item counts as approved only through a valid approval record (ADR 0011). `[proposed-only-flags]`
7. **The model never sees patient names or IDs.** They are masked before any model call by three blocking steps:
   1. Exact removal of the case's known identity values.
   2. Pattern removal for ID formats, in any case and with separators, without a checksum (ADR 0007).
   3. A leak scan on the final prompt.

   *Test:* scan every logged prompt. `[prompts-masked]`
8. **The agent can never read ground truth.** It is kept in `data/expected/`, which runtime code never loads. `[no-ground-truth-access]`
9. **Same inputs → same assessment, byte for byte.** "Inputs" are the verified evidence, the confirmed links, the nurse's answers, the enabled sources, the as-of date, the knowledge versions and the approval records. Prose, cost and latency are excluded. `[deterministic]`
10. **The agent has a step budget** of 8 tool calls per case in all, then escalates. Each call in a batch counts separately, and so does `answer`, the ninth tool, whose one call alone ends the case with the final JSON. `[step-budget]`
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

See [ARCHITECTURE.md](ARCHITECTURE.md) for the components, the trust boundaries and the hard case step by step. In short:
- code normalises the evidence;
- the typed knowledge layer holds products, rules and policies, each with source and version; products and rules also carry a status, and policies don't, because they can't decide a verdict (ADR 0011);
- the agent, with a fixed set of 9 tools, only points at evidence;
- code verifies those pointers, enumerates every reading and applies the approved rules;
- the UI renders the typed assessment.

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

1. **Routine.** A three-year-old has just arrived with an overseas booklet. Dose Desk maps the brands, says which doses count and what is due, and cites every fact.
2. **Hard case** (`hard-01`). The booklet's MMR dose 1 is on 11 Feb 2025, and dose 2 is written `03/04/2025`. Read as 4 March, that's 21 days later, so it doesn't count (R2). Read as 3 April, it's 51 days later, so it counts. Dose Desk asks one question. The user can answer it on screen, including "I don't know", and code decides the case again with the answer. A parent's recollection and an earlier clinic's record disagreeing with the booklet are designed but not built ([README](../README.md#designed-but-not-built)).
3. **Operations view.** Across 20 clinics last month it shows:
   - the number of overseas-record cases;
   - time spent, with labelled assumptions;
   - exception categories;
   - which fix pays off first.

   Approving one brand mapping (`ops-approve-01`) reruns the affected cases, with no model call.
