# Dose Desk: project brief

**An assistant that helps clinic nurses verify overseas vaccination records and plan catch-up doses.**

> Dose Desk is an MVP built as a forward-deployed engineering exercise. The customer, the people and all figures are fictional, and all patient data is synthetic. Nothing here is medical advice.

## Customer and problem

Kestrel Family Clinics is a fictional chain of 20 family clinics in Singapore, many of whose patients are expatriate and newly arrived families. When a child vaccinated abroad comes in, a nurse has to check the overseas record, work out which doses count under Singapore's National Childhood Immunisation Schedule (NCIS), plan any catch-up doses, and get the record into the National Immunisation Registry (NIR), which schools and other services rely on.

The records are hard to work with. They arrive as paper booklets or scans in other languages, use local brand names and different date formats, and often disagree with what the parent or an earlier clinic recorded. Easy cases take minutes. Hard ones wait for whichever experienced nurse is free, so queues build, senior staff are interrupted, clinics handle the same case differently, and a dose given too early can mean an extra visit.

Dose Desk makes the experienced nurse's way of working available at every clinic. It reads the record, maps each entry to the schedule, shows where sources disagree and why, and asks the nurse one targeted question when it cannot resolve a conflict. Only then does it check the history against the schedule rules and draft a catch-up plan. The nurse decides.

## Why this problem

- **It is a real, recurring workflow.** Nurses check overseas immunisation records when a child born abroad first visits a clinic; schools ask for registry records rather than health booklets; and foreign-born children aged 12 and under applying for long-term passes must show proof of diphtheria and measles vaccination.
- **The hard part is investigation, not lookup.** Messy, conflicting evidence is where an AI agent earns its place, while the schedule rules stay deterministic and auditable.
- **The stakes force good engineering.** Every conclusion must be traceable, the AI must have a hard boundary on what it may decide, and patient data has to stay in the clinic's environment.

## The two people

| | Head of Clinic Operations (business) | Head of Clinical Informatics (technical) |
| --- | --- | --- |
| Owns | Budget, clinic performance, staffing | Clinic system and registry submissions, data protection, clinical governance |
| Cares about | Time per overseas-record case, senior-nurse interruptions, repeat visits, consistency across clinics, cost, time to value | Where each conclusion comes from, how errors are caught, keeping rules in step with the NCIS, audit trail, patient data staying in their environment |

**Why they have not signed:** they are not convinced AI adds enough over a trained nurse and a checklist; they will not accept conclusions they cannot trace or uncontrolled access to patient records; and they worry about asking already stretched staff to learn a new tool.

## Main objections

| Objection | Short answer |
| --- | --- |
| A trained nurse and a checklist already do this | For easy cases, yes, and Dose Desk stays out of the way. It is for the hard ones that now wait for a senior nurse. We measure how many there are first; if there are few, you should not buy this. |
| AI should not be near a dosing decision | It does not make one. Code computes the assessment from versioned NCIS rules; the model reads and investigates but cannot change the verdict. Screening for contraindications stays with the nurse. |
| Patient data cannot leave | The proposed deployment runs in the clinic's environment, the model sees only the facts it needs (no names or IDs), and a local model is an option, subject to validation and a data-protection review. |
| Our nurses do not have time for a new tool | They do not use it at first. We start with an audit of past records and a silent trial, then a prep list for the next day's bookings, and only then help at the counter, starting with volunteers at one clinic. |
| How do we know it works? | Results on test cases built from the NCIS rules and on deliberately corrupted records, failures included; then an audit and a silent trial on the clinic's own past cases, reviewed by its medical lead. |
| Cost and timeline | A six-week, two-clinic evaluation at an illustrative fixed price (about SGD 20,000), credited against a first-year contract, with agreed go/no-go criteria. If it stops, the clinic keeps the baseline measurements, the data-quality findings and a reviewed test set. |

## What the demo shows

1. **Routine case.** A family has just arrived with a two-year-old and an overseas booklet. Dose Desk reads it, maps each brand to the schedule, says which doses count and what is due today, and cites the source of every fact.
2. **Hard case.** The booklet, the parent and an earlier clinic disagree, and one date can be read as day/month or month/day. One reading puts two measles doses three weeks apart, which does not count; the other puts them two months apart, which does. Dose Desk asks one question. The user answers it, including "I don't know", and sees the plan change or stay at "needs review". Inputs can be changed live.
3. **Operations view.** Across 20 clinics last month: how many overseas-record cases, how long they took, why they got stuck, and which fix pays off first. Approve one brand mapping and rerun the affected cases.

## How we would start

1. **Week 1, discovery:** shadow an experienced nurse (how hard cases get resolved) and a newer one (where they get stuck and who they ask). Time 30–50 real cases with names removed.
2. **Records audit:** run on last quarter's cases to find doses that do not count, duplicates, and records not yet in the NIR. No change to anyone's work.
3. **Silent trial and prep list:** Dose Desk runs alongside staff, then prepares the next day's bookings so the work happens before the family arrives.
4. **Help at the counter:** volunteer nurses at one clinic, with Dose Desk speaking up only when it disagrees. Experienced nurses review disagreements and approve rule changes.

## Assumptions and limitations

- Synthetic patients and records; errors are injected by a reproducible script, and the true answers are kept apart from anything the agent can see.
- Rules cover measles-mumps-rubella and varicella only, taken from the NCIS dated 12 October 2026. Where the NCIS is silent (for example, spacing between different live vaccines), the rule is marked as proposed for the medical lead, not guessed. Diphtheria, the other compulsory vaccine, comes next.
- Checks schedule criteria only: no contraindication screening and no clinical advice. Regulatory classification has not been assessed.
- A parent's recollection is a lead to investigate, never recorded as a dose. There is no automatic merging of patient records; possible matches need a person's confirmation.
- No live connection to the NIR or a clinic system; registry submission is shown as a prepared draft.
- Case volumes, times and costs are illustrative.
- Designed but not built: time-aware history and replay, an approvals workflow, staged rollout with a challenger version, and local-model deployment.

## Public sources

- National Childhood Immunisation Schedule (12 Oct 2026): https://isomer-user-content.by.gov.sg/18/34009f97-7100-4624-8eba-89fd5a2b4e3d/NCIS_October%202026.pdf
- CDA vaccinations and the National Immunisation Registry: https://www.cda.gov.sg/public/vaccinations/
- MOH, vaccination documentation for foreign-born children applying for long-term passes: https://www.moh.gov.sg/newsroom/documentation-of-diphtheria-and-measles-vaccination-required-for-foreign-born-children-applying-for-long-term-immigration-passes-in-singapore/
- NHG Polyclinics, child health services (checking overseas records): https://www.nhghealth.com.sg/find-care/Service/nhg-polyclinics-child-health-services
