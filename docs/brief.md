# Dose Desk: project brief

> Dose Desk is an MVP built as a forward-deployed engineering exercise. The customer, the people and all figures are fictional, and all patient data is synthetic. Nothing here is medical advice.

**The customer.** Kestrel Family Clinics, a (fictional) chain of 20 family clinics in Singapore serving many newly arrived expatriate families. When a child vaccinated abroad comes in, a nurse must work out which doses count under the National Childhood Immunisation Schedule (NCIS), plan catch-up doses, and get the record into the National Immunisation Registry, which schools and long-term-pass applications rely on.

**The problem.** Records arrive as booklets in other languages, with local brand names, mixed date formats (is `03/04/2025` 3 April or 4 March?) and entries that disagree with the parent or an earlier clinic. Easy cases take minutes; hard ones wait for a senior nurse. Queues build, clinics decide differently, and a dose given too early means another visit.

**Who uses it.** Clinic nurses at the counter; the medical lead approves rule and brand-name changes; operations sees why cases are stuck.

**What the agent answers.** (1) Which of this child's doses count, and what is due today? (2) When the record is ambiguous or conflicting, what can we conclude, and what one question would settle it? (3) Across 20 clinics, why are cases stuck, and which fix pays off first? The model reads and points at evidence; versioned, cited rules in code decide; the nurse confirms.

**What the model adds.** It reads what code can't: on booklet lines that name a vaccine but record no dose ("not given", "due", "entered in error"), code alone counted the dose in 3 of 3 test cases, while with the model none was wrong and each went to a nurse. And it proposes what the rules don't know yet: two brand spellings it recognised, once the medical lead approves them, settle 30 more of 300 cases (125 to 155).

**Why this problem.** It is a recurring, well-bounded workflow where the hard part is investigating messy evidence, which is where an agent earns its place, while the stakes force the right engineering: every conclusion traceable, a hard limit on what the AI decides, patient data kept in the clinic.

**The two people.**

| | Head of Clinic Operations (business) | Head of Clinical Informatics (technical) |
| --- | --- | --- |
| Owns | Budget, staffing, clinic performance | Clinic systems, registry submissions, data protection, clinical governance |
| Cares about | Time per hard case, senior-nurse interruptions, repeat visits, consistency, cost, time to value | Where each conclusion comes from, how errors are caught, keeping rules in step with NCIS updates, audit trail, data residency |

**Why they have not signed, and our answers.**

- *"A trained nurse with a checklist does this."* For easy cases, yes. Dose Desk is for the hard ones; we measure how many there are first, and if there are few, they should not buy.
- *"AI must not make dosing decisions."* It doesn't. Code applies approved NCIS rules; the model can only point at evidence and cannot change a verdict. Ambiguity gives "needs review" and one question, never a guess. 0 critical errors on 300 synthetic test cases.
- *"Patient data can't leave."* Names and IDs are removed before the model sees anything, and a leak scan blocks the call otherwise; deployment in their environment, a local model as an option.
- *"Our staff have no time for a new tool."* Start with a records audit and a silent trial; nurses only see it once it has proved itself.
- *"Cost and risk."* A six-week, two-clinic evaluation at an illustrative fixed price (about SGD 20,000), credited against year one, with go/no-go criteria agreed up front.

**Assumptions and limitations.** Synthetic patients and records with injected errors; ground truth kept apart from the agent. Rules cover MMR and varicella only, from the NCIS of 12 Oct 2026; where the NCIS is silent, a rule is marked *proposed* and only flags. No contraindication screening, no live registry or clinic-system connection, regulatory status not assessed. Case volumes, times and prices are illustrative. Evaluation: 300 generated cases from 14 templates (not independent), scored offline; the demo replays recorded model calls so it runs without a key.

**Run it:** `pnpm install --frozen-lockfile && pnpm demo`, or `pnpm ui` for the screens; see the [README](../README.md).

**Sources:** [NCIS, 12 Oct 2026](https://isomer-user-content.by.gov.sg/18/34009f97-7100-4624-8eba-89fd5a2b4e3d/NCIS_October%202026.pdf) · [CDA, vaccinations and the NIR](https://www.cda.gov.sg/public/vaccinations/) · [MOH, vaccination records for long-term passes](https://www.moh.gov.sg/newsroom/documentation-of-diphtheria-and-measles-vaccination-required-for-foreign-born-children-applying-for-long-term-immigration-passes-in-singapore/)
