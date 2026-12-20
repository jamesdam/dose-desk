# Dose Desk: project brief

> Dose Desk is an MVP built as a forward-deployed engineering exercise. Customer, people and figures are fictional; patient data is synthetic; not medical advice.

**The customer.** Kestrel Family Clinics, a chain of 20 family clinics in Singapore serving many newly arrived expatriate families. When a child vaccinated abroad comes in, a nurse must work out which doses count under the National Childhood Immunisation Schedule (NCIS), plan catch-up doses, and get the record into the National Immunisation Registry, which schools and long-term-pass applications rely on.

**The problem.** Records arrive as booklets in other languages, with local brand names, mixed date formats (is `03/04/2025` 3 April or 4 March?) and entries that disagree with the parent or an earlier clinic. Easy cases take minutes; hard ones wait for a senior nurse. Queues build, clinics decide differently, and a dose given too early means another visit. Investigating messy evidence is where an agent earns its place, and the stakes force traceable conclusions, a hard limit on what the AI decides, and patient data kept in the clinic.

**What the agent answers.** For the nurse at the counter: (1) Which of this child's doses count, and what is due today? (2) When the record is ambiguous or conflicting, what can we conclude, and what one question would settle it? For operations: (3) Across 20 clinics, why are cases stuck, and which fix pays off first? The model points at evidence; versioned, cited rules in code decide; the nurse confirms; the medical lead approves rule and name changes.

**What the model adds.** It reads what code can't: on lines naming a vaccine but recording no dose ("not given", "due", "entered in error"), code alone counted the dose in 3 of 3 test booklets; with the model none was wrong, and each went to a nurse. It also proposes brand names the rules don't know; two, once the medical lead approves them, settle 30 more of 300 cases (125 to 155).

**The two people.** The *Head of Clinic Operations* (business) owns budget, staffing and clinic performance, and cares about time per hard case, senior-nurse interruptions, repeat visits, consistency, cost and time to value. The *Head of Clinical Informatics* (technical) owns clinic systems, registry submissions, data protection and clinical governance, and cares about where each conclusion comes from, how errors are caught, keeping rules in step with NCIS updates, the audit trail and data residency.

**Why they have not signed, and our answers.**

- *"A trained nurse with a checklist does this."* For easy cases, yes. Dose Desk is for the hard ones; we count them first, and if there are few, they shouldn't buy.
- *"AI must not make dosing decisions."* It doesn't. Code applies approved NCIS rules; the model only points at evidence and cannot change a verdict. Ambiguity gives "needs review" and one question, never a guess. 0 critical errors on 300 synthetic cases and 3 trap booklets.
- *"Patient data can't leave."* Names and IDs are removed before the model sees anything, and a leak scan blocks the call otherwise; deployment in their environment, a local model as an option.
- *"Our staff have no time for a new tool."* A records audit and a silent trial first; nurses see it only once it has proved itself.
- *"Cost and risk."* A six-week, two-clinic evaluation at an illustrative fixed price (about SGD 20,000), credited against year one, with go/no-go criteria agreed up front.

**Assumptions and limitations.** Synthetic records with injected errors; ground truth kept apart from the agent. Rules cover MMR and varicella only, from the NCIS of 12 Oct 2026; where the NCIS is silent, a rule is marked *proposed* and only flags. No contraindication screening, registry or clinic-system connection; regulatory status not assessed. Volumes, times and prices are illustrative. Evaluation: 300 generated cases from 14 templates (not independent) and 3 trap booklets, scored offline on recorded model calls; no API key needed.

**Run it:** `pnpm install --frozen-lockfile && pnpm demo`, or `pnpm ui` for the screens; see the [README](../README.md). **Sources:** [NCIS, 12 Oct 2026](https://isomer-user-content.by.gov.sg/18/34009f97-7100-4624-8eba-89fd5a2b4e3d/NCIS_October%202026.pdf) · [CDA, vaccinations and the NIR](https://www.cda.gov.sg/public/vaccinations/) · [MOH, vaccination records for long-term passes](https://www.moh.gov.sg/newsroom/documentation-of-diphtheria-and-measles-vaccination-required-for-foreign-born-children-applying-for-long-term-immigration-passes-in-singapore/)
