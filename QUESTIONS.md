# Open questions

Format: date, question, current assumption. Resolved questions move to the bottom with the answer.

## Proposed rules: for the medical lead

These have no Singapore source. Each is `proposed`: it can only send a dose to `needs_review`. The precedent cited is foreign, so it is not Singapore policy.

- 2026-12-17: **P1, live-vaccine spacing.** Must two different live vaccines not given on the same day be spaced apart? *Proposal:* same day or at least 28 days apart, no grace, MMR/VAR products only; other live vaccines are outside automated coverage. Precedent: US ACIP and CDSi.
- 2026-12-17: **P2, grace period.** *Proposal:* no grace by default. A 4-day grace applies only to individually chosen past-dose minimums (for example, repeat MMR spacing), never to P1, R7 or planning future doses. Precedent: US ACIP and CDSi apply it per rule, not globally.
- 2026-12-17: **Which minimums P2's grace covers (spec 002).** The P2 proposal gives repeat MMR spacing only as an example. *Assumption:* P2 v1 covers R2 alone. Spec 003 widens it to R4 as P2 v2: P2 stays proposed, so this only adds escalations (a 24–27 day varicella gap at 13–17 becomes `needs_review`). P4 is not covered.
- 2026-12-17: **R2 under proposed P2 (spec 002, S2b owns).** R2's boundary pair says a repeat MMR dose 27 days after the first does not count, judged by R2 alone. P2 would count it (24-27 days falls inside its 4-day grace). *Assumption:* while P2 is proposed, a repeat MMR gap of 24-27 days is `needs_review`, not `does_not_count` (invariant 6). S2b adds this as a new test; R2's pair is not edited.
- 2026-12-17: **P3, minimum valid age beyond R7.** *Proposal:* the first birthday is the threshold for a first MMR or varicella dose to count, with no automatic grace. Tests cover the day before and the birthday itself. Precedent: US and UK guidance. Australia accepts first doses from 11 months.
- 2026-12-17: **P4, past varicella dose 2 under 13 given 4 weeks to 3 months after dose 1.** The NCIS's "3 months apart" plans the next dose; it doesn't say whether a shorter past interval is invalid. *Proposal:* accept a gap of at least 28 days, with no extra grace. Until it's approved, such doses are `needs_review`. Precedent: US ACIP.

## Product and policy

- 2026-12-17: **Parent recollection.** US guidance accepts written records only; UK guidance accepts "a reliable verbal history" at the vaccinator's judgement. *Assumption:* invariant 4: never a dose, only a lead.
- 2026-12-17: **Serology** as evidence of immunity instead of revaccination. *Assumption:* out of scope; shown as a limit.
- 2026-12-17: **Image input.** Scans contain the child's name and ID, which conflicts with invariant 7. *Assumption:* out of scope; designed, not built.

- 2026-12-17: **Model ids in recordings.** The replay key hashes the model id, but code and docs must not name AI vendors. *Assumption:* S1's single recording is hand-authored and uses the placeholder model id `hand-authored`. S3 decides how a real model id is configured and kept out of committed files, and re-records.
- 2026-12-17: **First doses before age rules (spec 001).** R2 proves an interval, not that a first dose counts. *Assumption:* in S1 the earliest dose per antigen is a dated baseline with no verdict, until S2b adds the age rules.

- 2026-12-17: **Interval baseline and same-day entries (spec 001, S2b owns).** R2 says "2-dose series at least 4 weeks apart". It doesn't say which earlier dose a third dose's interval is measured from (the one before it, or the last dose that counted), or whether two entries on the same date are one dose written twice or two doses. *Assumption:* S1 judges one pair per antigen only; more than two entries, or two on the same date in any reading, escalate as `series_unsupported`.
- 2026-12-17: **Dose order that depends on an ambiguous date (spec 001, S2b owns).** If reading a date one way changes which dose comes first, the baseline itself depends on the reading. *Assumption:* S1 picks no order; the case escalates as `order_ambiguous` with both lines, on stdout with exit 0. S2b decides how to present it.
- 2026-12-17: **Malformed model response (spec 001).** The spec defines escalations for bad pointers, not for a response that isn't a list of pointers at all. *Assumption:* it is an error with a non-zero exit, like a replay miss, not an assessment.

- 2026-12-17: **Age bands and "12 years" (spec 002).** Q9 says "The maximum age for MMRV is 12 years" and puts separate MMR/VAR at "13-17 years"; Q6/Q7 split varicella at 13. *Assumption:* "12 years" means up to the day before the 13th birthday, and a band uses the child's age on the date being judged (the dose date for a past dose, the visit date for a plan). R1's "12 months" means on or after the first birthday.
- 2026-12-17: **Weeks as days (spec 002).** *Assumption:* "4 weeks" is 28 days and "4-8 weeks" is 28–56 days; months stay calendar months (CDSi month-end, S2b).
- 2026-12-17: **Alias case (spec 002).** The labels write `PRIORIX` and `VARIVAX`; booklets write `Priorix`. *Assumption:* an alias that differs from the label's name only in letter case is approved with the product; any other spelling (`MMR-II`) is `proposed`. Matching itself stays case-sensitive, so `MR` never matches `Mr`.
- 2026-12-17: **SNOMED CT varicella code (spec 002).** `871919004` (varicella-zoster antigen only) also covers zoster vaccines. *Assumption:* the code records antigen content only, never product identity; antigens come from the label.
- 2026-12-17: **Product sources are US labels (spec 002).** Priorix, M-M-R II and VARIVAX cite their US labels (FDA/DailyMed), which state product content, not Singapore policy. A Singapore (HSA) label would be preferable but was not checked.
- 2026-12-17: **Past MMRV at 13 or older (spec 002).** Q9 ("The maximum age for MMRV is 12 years") says which product to use; it doesn't say whether a past MMRV dose given at 13 or older counts. *Assumption:* NCIS silent; R5 only plans and doesn't judge that dose. Decision 2 in spec 002.
- 2026-12-17: **R7's travel reason (spec 002).** R7 (Q11) covers an early dose given for travel, and no evidence type records why a dose was given. *Assumption:* R7 applies only with an explicit `givenForTravel: true` input; a dose before 12 months with no stated reason falls under P3 and is `needs_review` until P3 is approved. How the engine learns the reason is S2b's call.
- 2026-12-17: **Precedents for P3 and P4 (spec 002).** P4's precedent is now verbatim (F4: the 2007 ACIP varicella recommendation and the Pink Book varicella chapter both accept a dose 2 at least 28 days after dose 1 under 13), and P3's varicella half cites the Pink Book's "Minimum age for dose 1 is 12 months" (F5) beside the Green Book's MMR passage (F3). Both rules stay `proposed`: foreign precedent is not Singapore policy. Australia's 11-month acceptance (P3) is still not cited, because its handbook refused the fetch.
- 2026-12-17: **Reading order in the date question (spec 002).** Spec 002 check 8 words hard-01's question "Is it 4 March or 3 April?"; USERS.md's day-in-the-life table has "Is it 3 April or 4 March?". *Assumption:* the spec governs, and the question lists readings in chronological order, which is how the parser sorts them; S2b binds answers by date, never by position. USERS.md is left for the owner to align.

## Engine (spec 003)

- 2026-12-17: **P5, interval baseline (spec 003, decision 1).** CDSi measures an interval from the previous dose, counted or not (Logic Specification v4.6, CALCDTINT-1). That is foreign precedent, so P5 is `proposed`: the engine evaluates both the previous dose and the last counted dose as baselines, and a dose they disagree on is `needs_review` naming P5. An entry on the same date is a previous dose (CDSi glossary), so a same-day MMR duplicate settles `does_not_count` under both. For the medical lead.
- 2026-12-17: **A first dose counts unless a rule objects (spec 003).** No approved rule says a first dose counts; R2, R3 and R4 describe a "2-dose series". *Assumption:* a first dose counts when no approved or in-force proposed rule objects (P3 below 12 months, R7 for a travel dose), and its trace cites the antigen's series rule. For the medical lead.
- 2026-12-17: **Order that depends on an ambiguous date** (spec 001's `order_ambiguous`). *Assumption:* each world orders its own doses, and verdicts are compared per line and antigen, so the case-level escalation is removed.
- 2026-12-17: **How the engine learns R7's travel reason.** *Assumption:* the nurse confirms it as an input naming the entry (`--travel S1-Ln`), checked at the boundary and part of invariant 9's inputs. Booklet text never sets it.
- 2026-12-17: **Planned dose 2 before 15 months (spec 003, decision 5).** R1 puts routine dose 2 at 15 months; the catch-up rules give an interval only, and Q8 gives MMRV for dose 2 at "15 months to 12 years". *Settled for now:* a planned dose 2 uses R2, R3 or R4 from the baseline; MMRV is not offered for dose 2 before 15 months (R5 v2, citing Q8); a planned date before 15 months carries a visible flag naming R1. The medical lead may confirm or change this later.
- 2026-12-17: **Ages over 17.** The NCIS covers birth to age 17. *Assumption:* a visit at 18 or older escalates the case as `outside_ncis_ages`; doses are judged by the child's age on each dose date.
- 2026-12-17: **What "two different live vaccines" means for P1.** *Assumption:* two products whose antigen sets differ (an MMR and a varicella product), given on different days. Two MMR brands are the same vaccine, so R2 judges them. P1 stays `proposed`.
- 2026-12-17: **Unmapped and proposed-alias entries.** *Assumption:* such an entry is `unsupported`, and its possible content is a dimension whose readings are the antigen sets of the table's products plus "none". Evaluation is per antigen, so each antigen is still covered both ways, and ordinary booklets with a few unmapped lines stay under the 4,096-world cap. No question is asked: only an approval or a new product mapping settles it. A proposed-alias entry names its alias as awaiting approval.
- 2026-12-17: **Past MMRV at 13 or older** (spec 002). Still open. No MMRV product is in the table, so such an entry is `unsupported` and the question can't arise in S2b. CDSi case 2026-0072 counts an MMRV dose at 19 years: that is foreign precedent if it is ever needed.
- 2026-12-17: **CDSi test-case terms.** The CDSi page states no terms. CDC's "Use of Agency Materials" page says most of its website material is public domain and asks for attribution, no implied endorsement, and no change to substantive content. *Assumption:* reuse is allowed. The fixture keeps CDC's values verbatim and records Singapore deviations in a separate field.

## Resolved

- 2026-12-17: Stack: TypeScript 5.9 (typescript-eslint supports TypeScript below 6.1 only), Node 22, pnpm, vitest, eslint, prettier.
- 2026-12-17: A proposed rule or mapping that would change a verdict puts the dose in `needs_review` with a flag; it never decides the verdict.
- 2026-12-17: Booklet input is synthetic text records.
- 2026-12-17: **Catch-up rules apply to every overseas history.** R2 ("at least 4 weeks") and R4 (4 weeks minimum) also judge past doses. R3 v1 was used only for planning. R3 v2 (spec 003, decision 2) also judges a past dose 2 under 13: 3 calendar months or more counts, an approved interpretation of Q6 like R4's longer gap; a shorter gap is P4's and stays `needs_review` while P4 is proposed.
- 2026-12-17: **R7 source** confirmed: MOH parliamentary answer, Question 1549, 25 Feb 2026 (docs/ncis-extract.md Q11). It is limited to early doses given for travel; other doses before 12 months fall under P3.
- 2026-12-17: **Approver.** The fictional medical lead, recorded by role, with a "simulated approval" marker, basis, date and version. Proposed items have no approver.
- 2026-12-17: **Unknown products.** An unmapped entry is `unsupported`, with a visible reason. A proposed mapping is evaluated both ways. A plan that an unsupported entry could change is `needs_review`.
- 2026-12-17: **Date of birth and visit date (spec 003, decision 3).** A synthetic per-case `child.json` `{ dob, visit }`, read by code only. `hard-01` uses `2023-06-15` and `2025-05-20`; its expected file is synthetic and is updated with the fixture.
- 2026-12-17: **Month-end dates.** Adopt CDSi's convention: when the target day doesn't exist, use the 1st of the next month (31 Jan + 1 month = 1 Mar). Implemented in S2.
- 2026-12-17: **Date library.** None. Built-in UTC date operations plus the existing parser, which keeps every reading. No library returns both readings of an ambiguous date.
- 2026-12-17: **Invariant 1** as worded in SPEC.md. It is tested by mutating the model's claimed dates, verdicts and narrative in replay. Invented spans, and spans that don't cover a whole entry (for example `Priorix` taken from `Priorix-Tetra`), are rejected, and a coverage check catches dropped entries.
- 2026-12-17: **Per-antigen results** accepted (ADR 0005).
- 2026-12-17: **Agent loop:** one bounded tool-calling loop, no framework (ADR 0009).
- 2026-12-17: **Ontology layer:** the typed knowledge model, with a why-trace and approval records as engine inputs; no RDF store or export (ADR 0011).
- 2026-12-17: **Demo approval** is the brand mapping in `ops-approve-01`, not rule P4: a clinical basis typed live would come too close to inventing a clinical fact.
- 2026-12-17: **Approved dependency:** fast-check (property-based tests), to be added when S2 first uses it.
- 2026-12-17: **Licence:** MIT.
