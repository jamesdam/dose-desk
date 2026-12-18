# Users

> Fictional customer and people, for walking the product through each person's eyes in spec reviews. See [brief.md](brief.md) for the buyer and the technical lead, and [SPEC.md](SPEC.md) for what is built. Every name below is invented. Where a story touches an overseas schedule, it stays vague on purpose.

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

## Personas

Kestrel Family Clinics is the fictional chain: 20 clinics, many expatriate families. Only nurses and the medical lead use Dose Desk. Leadership buys and governs it. The front desk meets its output. Parents and children never see it, but they live with what it produces.

### Nurses

**Rosalind Ong, 48, nurse manager at one Kestrel clinic.**
- *Background:* 20 years in nursing. Runs the rota and the counter. She hears every complaint about waiting time first.
- *Goals:* a short queue, nurses who are not stuck, the same answer at every clinic.
- *Fears:* a tool that adds steps for her nurses; being the manager whose clinic submitted a wrong registry record.
- *Meets Dose Desk:* the next day's prep list, which she reads before the morning huddle to plan who covers the counter. Later, the weekly count of cases held for review.
- *Story:* At 8:15 Rosalind opens the prep list. Of 14 bookings, 11 are marked routine and 3 are marked "needs a question", each with the question already written. She puts Farah on the afternoon desk and leaves Daniel with the morning's easy cases. For the first time in months, she doesn't have to guess which family will turn into a 40-minute wait.

**Farah Ismail, 41, senior nurse.**
- *Background:* 12 years at Kestrel. The person colleagues call when a booklet is in another language or two sources disagree. She resolves hard cases from memory and a private checklist.
- *Goals:* fewer interruptions; a decision she can make in two minutes; her reasoning written down so it outlives her.
- *Fears:* a tool that sounds sure and is wrong; being asked to rubber-stamp something she can't trace.
- *Meets Dose Desk:* cases routed to her after a nurse answered "I don't know", with the evidence and both readings' consequences already laid out.
- *Story:* Between two patients, Farah opens a routed case. Both readings of one date sit side by side, with what each would mean for the second dose. She picks one in two minutes and the decision is logged under her name. Then she notices the tool never called the dose valid on its own, and decides she can trust it with the next one.

**Daniel Koh, 24, junior nurse in his first year.**
- *Background:* Joined Kestrel eleven months ago. Strong on routine visits; stuck on foreign brand names and unfamiliar date formats.
- *Goals:* a clear answer without interrupting anyone, and a safe way to say "not sure".
- *Fears:* being blamed for a mistake; looking slow in front of a waiting family.
- *Meets Dose Desk:* the single question at the counter, the evidence panel, and the "I don't know" button.
- *Story:* A booklet line reads `03/04/2025`. Daniel can't tell whether that is 3 April or 4 March, and the family is watching him. Dose Desk asks him exactly that, and tells him to look for another date on the page that shows the format. He finds `25/03/2025`, answers, and the plan updates. He didn't have to walk to Farah's room.

### Clinic leadership

**Dr Priya Nair, 52, medical lead.**
- *Background:* Family physician; approves clinical rules for the chain. About two hours a week for this.
- *Goals:* every rule traceable to a source and every change under her control.
- *Fears:* liability for rules she never saw; a proposed rule quietly acting as an approved one.
- *Meets Dose Desk:* the weekly review of proposed rules and brand mappings, and the rerun of affected cases once she approves one.
- *Story:* On Friday the review lists one unapproved product name that held up several cases. She approves the mapping, with her role and the date recorded, and the affected cases rerun. She notes that nothing changed for any case that did not depend on it.

**Marcus Lim, 45, Head of Clinic Operations (buyer).** Owns budget and staffing. Wants shorter handling time, fewer senior interruptions and fewer repeat visits, and won't pay unless the clinic's own numbers show it. He meets Dose Desk as the operations view and the evaluation's go/no-go figures.

**Hui Min Chua, 43, Head of Clinical Informatics (technical).** Owns the clinic system, registry submissions and data protection. Wants every conclusion traceable, patient data kept in the clinic's environment, and rules kept in step with the schedule. She meets Dose Desk as the run log, the rule versions and the masking checks.

### Front desk

**Aisyah Rahman, 29, clinic assistant.**
- *Background:* Books visits, checks identity, collects documents. Not a clinician and not allowed to advise on doses.
- *Goals:* tell the family on the phone exactly what to bring, so the visit is one visit.
- *Fears:* a family returning because a document was missing; saying something that sounds like medical advice.
- *Meets Dose Desk:* the booking list that feeds the prep list, and the checklist of documents to request.
- *Story:* A mother books a visit for her two-year-old. Aisyah asks for the overseas booklet and any earlier clinic's record, and notes that the mother thinks there was "a shot at the airport clinic". She records that as a note on the booking, not as a dose. The next day the nurse sees all of it before the family walks in.

### Parents (not users)

**Hannah Brooks, 36, expatriate from the US, mother of Owen, 2.**
- *Background:* Arrived three weeks ago on an employment pass. Holds a neat booklet from her paediatrician.
- *Goals:* get her son's record accepted and any catch-up planned in one visit.
- *Fears:* being told he must start over; finding she needs documents she didn't bring.
- *Meets Dose Desk:* the printed plan the nurse hands her, with each dose and its source.
- *Story:* Hannah's booklet is clean and every brand maps. The nurse tells her which doses count and what is due today, and shows her the line in the booklet each answer comes from. She leaves with one plan and no second appointment.

**Linh Tran, 33, relocating from Southeast Asia, mother of Mai, 6.**
- *Background:* Her daughter's booklet is in Vietnamese, with local brand names. The school has asked for a registry record.
- *Goals:* get Mai into school without redoing vaccines the booklet already shows.
- *Fears:* a language barrier that makes the clinic discard the booklet; being sent away for paperwork.
- *Meets Dose Desk:* the nurse's explanation of which entries were understood, and which were held for review.
- *Story:* Two entries in Mai's booklet use brand names the tool can't map. It does not count them as zero doses. It marks them "unsupported" and tells the nurse why. The nurse tells Linh plainly that two entries need a check before anything is entered, and when she can expect to hear back.

**Jason Teo, 44, Singaporean returning after years abroad, father of Chloe, 14, and Ethan, 9.**
- *Background:* Both children were vaccinated overseas. His own childhood record is in Singapore, so he assumes the registry already knows his children.
- *Goals:* a quick check that nothing is missing before the school term.
- *Fears:* learning his children are "behind" after all these years.
- *Meets Dose Desk:* the plan for each child, which differs by age.
- *Story:* Jason is surprised that the registry has no entry for his children. The nurse explains it has to be prepared from their booklets. She mentions the plan for Chloe is different from Ethan's, because of her age.

**Elena Marchetti, 38, mother of Leo, 2.**
- *Background:* Moved from Europe eight months ago. Remembers "a measles shot at the airport clinic" before they left. An earlier Singapore clinic recorded one MMR dose.
- *Goals:* settle the question without a fourth visit.
- *Fears:* being told the dose she remembers "doesn't count" with no explanation; being told Leo needs everything again.
- *Meets Dose Desk:* her recollection appears as a lead, never as a dose, and she is asked to confirm details.
- *Story:* Elena tells the nurse about the airport shot. Dose Desk shows it as a lead and notes that it may be the same visit as the earlier clinic's record, but does not merge them. The nurse asks Elena where and when. The answer shapes the question, but doesn't become a dose.

### Children

**Leo Marchetti, 2.** The hard case (`hard-01`, walkthrough below). Whether his second dose counts depends on a date format; a wrong call either wastes a visit or leaves a gap, and he feels the needle either way.

**Chloe Teo, 14.** From her father's seat: a teenager who "had chickenpox shots" overseas. Varicella catch-up intervals change at 13: the NCIS gives 3 months apart under 13 and 4–8 weeks at 13–17. So her age on the visit date, not her age when vaccinated, decides how the next dose is planned. Her case shows why Dose Desk computes ages from dates and never from a stated age.

### Others touched by the output

- **School or student-pass process.** Asks for registry records rather than the booklet. Needs the NIR entry to be correct and complete.
- **The registry (NIR).** Receives the prepared draft once the nurse approves it. Dose Desk does not submit anything itself.
- **The earlier clinic.** Its record may conflict with the booklet. Dose Desk shows both and never overwrites either.

## Walkthrough: Monday 9:40, the hard case

The Marchetti family arrives with Leo. They have a booklet from overseas, Elena remembers "a measles shot at the airport clinic", and an earlier clinic in Singapore recorded one MMR dose. The booklet shows MMR dose 1 on 11 Feb 2025 and dose 2 on `03/04/2025`: either 4 March (21 days later, too soon) or 3 April (51 days later, valid).

**Today**
1. Daniel, at the counter, can't read the brand name, and isn't sure whether the date is 3 April or 4 March.
2. He interrupts Farah, who is with another patient. The Marchettis wait.
3. Farah works it out from memory and a checklist. Nothing records why.
4. The two readings disagree about whether the second measles dose counts. To be safe she books another visit, and the family comes back.

**With Dose Desk**

The table is the design. `hard-01` holds the booklet, its question and the answers; the earlier clinic's record and the parent's recollection are designed but not built ([README](../README.md#designed-but-not-built)).

| Time | What happens | Demo step | Eval case |
| --- | --- | --- | --- |
| Sunday night | The prep list runs on Monday's bookings, which Aisyah entered. Dose Desk has already mapped the brand and laid out the booklet, earlier-clinic and parent evidence side by side, with every fact citing its source. Rosalind sees it in her morning huddle. | Scene 2 (opening state) | `hard-01` for the booklet; the earlier-clinic and parent evidence are designed, not built |
| 9:40 | Daniel sees one question: "Booklet line 4 reads 03/04/2025. Is it 3 April or 4 March? Is there another date on that page that shows the format?" | Scene 2 (the question) | `hard-01` |
| 9:41 | Elena's recollection is shown as a lead, not a dose. Possibly the same visit as the earlier clinic's MMR record; not merged. | Designed, not built | none |
| 9:42 (a) | Daniel finds a date like `25/03/2025` on the same page, confirms day/month, and answers. The plan updates: the second dose counts, nothing due today. | Scene 2 (answer) | `hard-01` |
| 9:42 (b) | Or he answers "I don't know". The case stays `needs_review` and is routed to Farah, with the evidence laid out and the two readings' consequences side by side. | Scene 2 ("I don't know") | `hard-01-unknown` |
| 10:15 | Farah decides in two minutes, between patients. Her decision is logged against the case. | Scene 2 (decision log) | `hard-01-unknown` |
| Friday | Across the week, several cases were held at `needs_review` by the same unapproved product name. Dr Nair approves that mapping in her weekly review, and the affected cases rerun. Marcus sees the held count fall in the operations view. | Scene 3 (approve and rerun) | `ops-approve-01` |

## Lens questions

One question per key persona for a spec reviewer to ask on their behalf.

- **Rosalind (nurse manager):** does this shorten my queue, or add a step for my nurses?
- **Farah (senior nurse):** can I see why it concluded this, and can I override it in two minutes?
- **Daniel (junior nurse):** can I act on this without asking someone?
- **Dr Nair (medical lead):** is every rule that affected this verdict approved, and can I see who approved it and when?
- **Marcus (operations):** can I show a number from our own cases that says this was worth it?
- **Hui Min (informatics):** where did each conclusion come from, and what left the clinic's environment?
- **Aisyah (front desk):** do I know exactly what to ask the family to bring, without giving medical advice?
- **Hannah (US family):** do I leave with one plan and one visit?
- **Linh (overseas booklet):** if you can't read my booklet, do you say so, or silently treat it as nothing?
- **Jason (returning family):** does the plan make sense for each child's age?
- **Elena (parent who remembers a dose):** is what I remember used as a lead, and is it ever recorded as a dose? (It must never be.)
- **Chloe (teenager):** does the plan use my age on the visit date, since the rules change at 13?
