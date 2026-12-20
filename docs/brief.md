# Dose Desk: project brief

> Dose Desk is an MVP built as a forward-deployed engineering exercise. Customer, people and figures are fictional; patient data is synthetic; not medical advice.

**In short:** Dose Desk tells nurses which overseas vaccine doses count in Singapore and what is due today. On hard cases it asks one question instead of guessing. In testing on synthetic cases it made **0 critical errors** (confident wrong verdicts).

**For:** the Head of Clinic Operations (nurse time, cost) and the Head of Clinical Informatics (traceability, errors, data protection).

## The problem

Kestrel Family Clinics runs 20 clinics in Singapore serving many newly arrived expatriate families. For each child vaccinated abroad, a nurse must decide which doses count under the National Childhood Immunisation Schedule (NCIS), plan catch-up doses, and update the National Immunisation Registry, which schools and long-term passes rely on.

Booklets use other languages, local brand names and ambiguous dates (`03/04/2025`: 3 April or 4 March?), and can disagree with the parent or an earlier clinic. Hard cases wait for a senior nurse, clinics decide differently, and a dose given too early means another visit.

## What it answers

1. **Nurse:** Which of this child's doses count, and what is due today?
2. **Nurse:** When the record is ambiguous or conflicting, what can we conclude, and what one question would settle it?
3. **Operations:** Across 20 clinics, why are cases stuck, and which fix pays off first?

**Who decides:** the model points at evidence; versioned, cited rules in code decide; the nurse confirms; the medical lead approves rule and brand-name changes.

## What the model adds

- **Trap lines.** Some lines name a vaccine but record no dose ("not given", "due", "entered in error"). Code alone, with no AI, counted the dose in 3 of 3 test booklets. With the model, none was wrong and each went to a nurse.
- **Unknown brand names.** It proposes names the rules don't know; approving two settles 30 more of 300 cases (125 to 155).

## Your concerns, our answers

- *"A nurse with a checklist does this."* For easy cases, yes. Dose Desk is for hard ones; we count them first, and if few, don't buy.
- *"AI must not make dosing decisions."* It doesn't. Code applies approved NCIS rules; the model cannot change a verdict. Ambiguity gives "needs review" and one question. 0 critical errors on 300 test cases and 3 trap booklets.
- *"Patient data can't leave."* Names and IDs are removed before the model sees anything; a leak scan blocks the call otherwise. Deployed in your environment; local model optional.
- *"No time for a new tool."* A records audit and a silent trial (running unseen) first; nurses see it only once it has proved itself.

**Next step:** a **six-week, two-clinic evaluation** at an illustrative fixed price (about SGD 20,000), credited against year one, with go/no-go criteria agreed up front.

## Limits

- Rules cover MMR (measles, mumps, rubella) and varicella (chickenpox), from the NCIS of 12 Oct 2026. Where the NCIS is silent, a rule is *proposed* and only flags.
- No contraindication screening, registry or clinic-system connection; regulatory status not assessed; volumes, times and prices illustrative.
- Tests: 300 generated cases (14 templates, not independent) and 3 trap booklets, scored offline against labels kept apart from the system.

**Try it:** `pnpm install --frozen-lockfile && pnpm demo`, or `pnpm ui` for the screens, no API key needed. Where to click and what to notice: the [reviewer's guide](GUIDE.md). **Sources:** [NCIS, 12 Oct 2026](https://isomer-user-content.by.gov.sg/18/34009f97-7100-4624-8eba-89fd5a2b4e3d/NCIS_October%202026.pdf) · [CDA, vaccinations and the NIR](https://www.cda.gov.sg/public/vaccinations/) · [MOH, vaccination records for long-term passes](https://www.moh.gov.sg/newsroom/documentation-of-diphtheria-and-measles-vaccination-required-for-foreign-born-children-applying-for-long-term-immigration-passes-in-singapore/)
