# Open questions

Format: date, question, current assumption. Resolved questions move to the bottom with the answer.

## Proposed rules (NCIS is silent): for the medical lead

- 2026-12-17: **P1, live-vaccine spacing.** Must two different live vaccines not given on the same day be spaced apart? If so, by how much, with or without a grace period, and which vaccines count as live (only MMR/VAR products, or also BCG, Japanese encephalitis live, yellow fever)? *Assumption:* proposed, 28 days, no grace, MMR/VAR products only. US CDSi uses 28 days with no grace between different live vaccines.
- 2026-12-17: **P2, grace period.** Is there a grace period on minimum ages and intervals, and on which rules? *Assumption:* proposed, 4 days, set per rule. US CDSi applies 4 days per dose, with exceptions such as varicella dose 2's minimum age.
- 2026-12-17: **P3, minimum age for a dose to count.** R7 covers MMR doses at 6–11 months. What about varicella before 12 months, MMR before 6 months, and the exact boundary (12 months to the day, or with grace)? *Assumption:* proposed, 12 months. US and UK guidance discount measles-containing doses before the first birthday. Australia accepts first doses from 11 months.

## Interpretation of the NCIS text

- 2026-12-17: **Catch-up intervals.** The 4-week MMR and 3-month varicella intervals are written under "Catch-up". Do they apply to doses given on a routine schedule overseas? *Assumption:* yes, every overseas history is evaluated as catch-up.
- 2026-12-17: **"3 months apart" (VAR, under 13).** Is this a minimum? A dose given 4–12 weeks after dose 1 would count under US CDSi, but not under this reading. *Assumption:* minimum of 3 months, so a shorter gap does not count. This is a likely demo fork for "approve a rule, rerun".
- 2026-12-17: **"4–8 weeks apart" (VAR, 13–17).** *Assumption:* 4 weeks is the minimum; a longer gap is still valid.
- 2026-12-17: **Month-end dates.** Today, adding months to 31 January gives 28/29 February. US CDSi rolls forward to 1 March. *Assumption:* adopt the CDSi convention in T5 unless told otherwise.

## Sources

- 2026-12-17: **R7 source link.** The MOH parliamentary answer of 25 Feb 2026 (an MMR dose at 6–11 months does not replace the two-dose series) needs a URL and an exact quote before R7 is marked approved. *Assumption:* R7 is listed as approved in SPEC.md, pending the link.
- 2026-12-17: **Approver.** Each rule records an approver. Who is it for this MVP? *Assumption:* the fictional customer's medical lead, recorded by role, not name.

## Product and policy

- 2026-12-17: **Per-antigen results.** A measles-only or MR dose counts only toward the antigens it contains, so a child from an MR-only schedule still needs mumps cover. *Assumption:* yes, per antigen, grouped as "MMR" for display.
- 2026-12-17: **Parent recollection.** US guidance accepts written records only. UK guidance accepts "a reliable verbal history" at the vaccinator's judgement. *Assumption:* invariant 4; never a dose, only a lead.
- 2026-12-17: **Serology** as evidence of immunity instead of revaccination. *Assumption:* out of scope; mentioned as a limit.
- 2026-12-17: **Unknown or unapproved products.** Do they give "needs review", or "unsupported"? *Assumption:* a proposed mapping gives `needs_review`; a product with no mapping at all gives `unsupported` for that entry, plus a flag.
- 2026-12-17: **Image input.** Scans contain the child's name and ID, which conflicts with invariant 7. *Assumption:* out of scope. Booklets are synthetic text; image input would need masking before any model call. Listed as designed, not built.

## Engineering

- 2026-12-17: **Invariant 1 wording.** "Altering model output cannot change the verdict" can't hold literally if the model misses a booklet line entirely. SPEC.md narrows it: the model's claimed dates, verdicts and narrative can't change the verdict, and a code-side coverage check catches dropped entries. Please confirm.
- 2026-12-17: **Agent framework (T6).** The agent has a small fixed tool set and needs a strict step budget and replay. A plain tool-calling loop may be simpler to explain than a framework. *Assumption:* follow TASKS.md as written (Mastra time-boxed to 1 hour, then the plain loop).
- 2026-12-17: **TypeScript 5.9, not 7.** typescript-eslint supports TypeScript below 6.1 only. *Assumption:* TypeScript 5.9.3.

## Resolved

- 2026-12-17: Stack: TypeScript, Node 22, pnpm, vitest, eslint, prettier.
- 2026-12-17: A violated or applicable *proposed* rule puts the dose in `needs_review` with a flag; it never decides the verdict.
- 2026-12-17: Booklet input is synthetic text records.
