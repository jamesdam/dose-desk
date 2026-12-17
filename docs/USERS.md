# Users

> Fictional customer and people. See [brief.md](brief.md) for the buyer (Head of Clinic Operations) and the technical lead (Head of Clinical Informatics).

## Ideal customer profile

**Good fit:** private clinic chains in Singapore that have:
- 10–50 clinics;
- many expatriate or newly arrived families;
- a childhood vaccination service;
- a medical lead who can approve rules;
- a clinic system that can export records.

**Poor fit:**
- Polyclinics, which have their own national processes and scale.
- Single-doctor practices, which have too few cases to justify a tool.
- Chains with few foreign-born patients, where the problem is rare.

**Buying triggers:**
- Complaints about queues.
- Losing a senior nurse who carried the hard cases.
- Expansion into new clinics.
- An audit finding bad registry records.

## People

| | Senior nurse | Newer nurse | Medical lead | Parent (not a user) |
| --- | --- | --- | --- | --- |
| Background | 12 years; resolves the hard cases | 1 year | Approves rules; about 2 hours a week for this | Recently arrived in Singapore |
| Today | Interrupted by colleagues' hard cases | Gets stuck on foreign brands and languages, then asks around | Asked ad hoc, case by case | Repeat visits, unclear next steps |
| Wants | Fewer interruptions | A clear answer, and a safe way to say "not sure" | Traceable, controlled rules | One visit and a clear plan |
| Fears | A confidently wrong tool | Being blamed for a mistake | Liability for rules they didn't see | Being told their child needs everything again |

## Walkthrough: Monday 9:40, the hard case

A family arrives with a two-year-old. They have a booklet from overseas, the parent remembers "a measles shot at the airport clinic", and an earlier clinic in Singapore recorded one MMR dose. The booklet shows MMR dose 1 on 11 Feb 2025 and dose 2 on `03/04/2025`: either 4 March (21 days later, too soon) or 3 April (51 days later, valid).

**Today**
1. The newer nurse at the counter can't read the brand name, and isn't sure whether the date is 3 April or 4 March.
2. They interrupt the senior nurse, who is with another patient. The family waits.
3. The senior nurse works it out from memory and a checklist. Nothing records why.
4. The two readings disagree about whether the second measles dose counts. To be safe she books another visit, and the family comes back.

**With Dose Desk**

| Time | What happens | Demo step | Eval case |
| --- | --- | --- | --- |
| Sunday night | The prep list runs on Monday's bookings. Dose Desk has already mapped the brand and laid out the booklet, earlier-clinic and parent evidence side by side, with every fact citing its source. | Scene 2 (opening state) | `hard-01` |
| 9:40 | The newer nurse sees one question: "Booklet line 4 reads 03/04/2025. Is it 3 April or 4 March? Is there another date on that page that shows the format?" | Scene 2 (the question) | `hard-01` |
| 9:41 | The parent's recollection is shown as a lead, not a dose. Possibly the same visit as the earlier clinic's MMR record; not merged. | Scene 2 (evidence panel) | `hard-01`, `dup-*` |
| 9:42 (a) | The nurse finds a date like `25/03/2025` on the same page, confirms day/month, and answers. The plan updates: the second dose counts, nothing due today. | Scene 2 (answer) | `hard-01` |
| 9:42 (b) | Or she answers "I don't know". The case stays `needs_review` and is routed to the senior nurse, with the evidence laid out and the two readings' consequences side by side. | Scene 2 ("I don't know") | `hard-01-unknown` |
| 10:15 | The senior nurse decides in two minutes, between patients. Her decision is logged against the case. | Scene 2 (decision log) | `hard-01-unknown` |
| Friday | Across the week, several cases were held at `needs_review` by the same unapproved product name. The medical lead approves that mapping in their weekly review, and the affected cases rerun. | Scene 3 (approve and rerun) | `ops-approve-01` |
