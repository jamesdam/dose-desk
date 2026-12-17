# 001. Walking skeleton: `hard-01` from booklet text to assessment

- **Issue:** #2 · **Critical:** yes · **Invariants:** 1, 3, 9, 12 · **ADRs:** 0001, 0002, 0005, 0006, 0007, 0008, 0011
- **Approved:** (human, date). Nothing is built until this line is filled in.

## Decisions for the human

1. **How the model points at a dose entry.** Options: (a) source, line number and the exact text of that whole line; (b) character offsets plus the quoted text; (c) quoted text only, which code then searches for. **Recommend (a):** a single equality check proves both "verbatim" and "whole entry", identical lines stay distinct, and it matches the UI's `L4` chip. Entries that span several lines (S5 data) would later need a line range.
2. **How dose 1's date is written in the fixture.** Options: (a) `11 Feb 2025`; (b) `11/02/2025`, which is also ambiguous (11 Feb or 2 Nov), giving 4 worlds and a dose order that flips between them; (c) ISO `2025-02-11`. **Recommend (a):** the scene keeps exactly one ambiguous fact, and mixed formats are realistic. The parser then needs two formats: `NN/NN/YYYY` and `D Mon YYYY`.
3. **Dose 1's verdict while R2 is the only rule.** Options: (a) `counts`, citing R2 v1, with `rulesEvaluated: [R2 v1]` at the top of the assessment so the narrow scope is explicit; (b) `needs_review` with the reason "age rules not built yet"; (c) leave dose 1 out. **Recommend (a):** it's truthful about which rules ran, it matches DESIGN.md, and nothing in S1 reaches a nurse (CLI only). S2b adds the age rules.

## Outcome and checks

`pnpm cli assess hard-01` runs the hard case from booklet text to a typed assessment, with no UI and no API key.

| # | Acceptance check (command or observable behaviour) |
| --- | --- |
| 1 | **First failing test.** `pnpm cli assess hard-01` prints JSON in which measles, mumps and rubella for entry `S1-L4` are `needs_review`, `splitBy: ["date:S1-L4"]`, with readings `2025-03-04` and `2025-04-03`. Entry `S1-L3` `counts` under R2 v1. |
| 2 | Inv. 3 `[ambiguity-escalates]`: the two readings give `does_not_count` (21 days) and `counts` (51 days), so the dose is `needs_review` and `splitBy` names `date:S1-L4`, the fact a question would target. An ambiguous date whose readings agree settles, with no `splitBy`. |
| 3 | Inv. 9 `[deterministic]`: two runs of the command produce byte-identical stdout. |
| 4 | Inv. 12 `[replay-no-key]`: the command passes with no API key in the environment. A request with no recording fails with an error naming its hash. No live client exists. |
| 5 | Inv. 1 `[verdict-ignores-model-claims]`: changing the recording's claimed dates, verdicts and narrative leaves the assessment byte-identical. A quote that isn't verbatim, or covers only part of a line (`Priorix` from `Priorix-Tetra`), is rejected. Dropping the `S1-L4` pointer fails coverage, so the case is `needs_review`. |
| 6 | `pnpm check` passes, and CI's ground-truth step finds no `data/expected` reference under `src/`. |

## Plan

- **Approach:** `src/cli.ts` loads `data/cases/hard-01/` (`booklet.txt`, `identity.json`, `recordings/`). The adapter splits the booklet into lines `S1-L1…`. Exact identity values are masked, the request is built in a fixed key order, and the response is replayed by hash. Each pointer is validated at the boundary and verified (Decision 1), and coverage requires every date-like token to be inside an accepted entry. The adapter's two formats yield every valid reading, one dimension per ambiguous date. Worlds are the cartesian product of those dimensions. In each world, R2 (`minIntervalDays: 28`, NCIS p3 Q5, approved) runs per antigen on the single approved product `Priorix → measles, mumps, rubella`, matched as a whole word. Worlds that agree settle the verdict; worlds that disagree give `needs_review` with `splitBy`. Unknown fields in the response (claimed dates, verdicts, narrative) are never read.
- **Assessment shape, ready for the why-trace (ADR 0011):** a discriminated union.
  - `{ kind: "assessed", rulesEvaluated: RuleRef[], doses: DoseAssessment[] }` or `{ kind: "escalated", reason: "pointer_rejected" | "coverage_gap", lines: LineId[] }`.
  - `DoseAssessment` = `{ entry: LineId, antigen }`, plus either `{ status: "counts" | "does_not_count", rule: RuleRef, reading }` or `{ status: "needs_review", splitBy: DimensionId[], readings }`.
  - Every field is a reference (`LineId`, `RuleRef = { id, version }`, `DimensionId`), not a copy. S2b adds `trace` from these same references without reshaping. Order is fixed (line, then antigen), so the JSON is byte-stable.
- **Reuse:**
  - `node:crypto` `createHash('sha256')` for the replay key;
  - `node:util` `parseArgs` for the CLI;
  - `node:fs/promises` to read fixtures;
  - `Date.UTC` and `toISOString` for calendar checks and day counts;
  - `JSON.stringify` on objects built in a fixed order (no canonicaliser);
  - Node's built-in TypeScript type stripping to run `src/cli.ts` (`engines` becomes `>=22.18`; tsconfig gains `allowImportingTsExtensions` and `erasableSyntaxOnly`).

  **Hand-written:**
  - the date-reading parser, because no library returns every reading (QUESTIONS.md, resolved), and `Date.parse` varies by engine;
  - the response type guard (~20 lines), because no schema library is approved;
  - the cartesian product (~10 lines), which has no standard-library equivalent.
- **New dependencies:** none.
- **Fixture:**
  - `booklet.txt`: L1 has the synthetic name, L2 is a header, L3 is `MMR Priorix 11 Feb 2025` and L4 is `MMR Priorix 03/04/2025`;
  - `identity.json`: the synthetic name and ID, apart from the text;
  - one hand-authored recording, whose model id is the placeholder `hand-authored` (see QUESTIONS.md);
  - `data/expected/hard-01.json` holds the expected verdicts, for the S5d harness only. No test or runtime code reads it.
- **Out of scope:** age rules and R1, R3–R7, and P1–P4 (S2a/S2b); the full product table and alias statuses (S2a); nurse answers and the why-trace (S2b); the clinic record, parent statement and DOB; tools, the agent loop, pattern masking, the leak scan, the step budget and the run log (S3); the record and live modes; the world cap (S2b); dismissals in coverage; multi-line entries.

## Tasks

Test-first; tasks in the same group touch disjoint files. Group 0 runs first, groups A run in parallel, then B, then C.

| # | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- |
| 1 | Fixture files, `cli` script and tsconfig/engines change; acceptance test `test/hard-01.test.ts` (check 1) runs the CLI as a child process | 0 | | [ ] |
| 2 | `src/data/dates.ts`: readings for `NN/NN/YYYY` and `D Mon YYYY`; invalid calendar dates dropped; identical day and month give one reading | A | | [ ] |
| 3 | `src/data/booklet.ts`: text → lines `S1-Ln` (CRLF-safe) | A | | [ ] |
| 4 | `src/agent/mask.ts`: exact removal of identity values; the test asserts the built request contains none | A | | [ ] |
| 5 | `src/agent/replay.ts`: request hash → recording; a miss throws, naming the hash (check 4) | A | | [ ] |
| 6 | `src/knowledge/rules.ts` and `products.ts`: R2 v1 and Priorix, each with source and status; R2 rule test at 27, 28 and 51 days, citing NCIS p3 Q5 | A | | [ ] |
| 7 | `src/decide/verify.ts`: response type guard, whole-line verification, coverage (check 5, rejection cases) | A | | [ ] |
| 8 | `src/decide/assess.ts`: dimensions, worlds, R2 per antigen, settling and `splitBy` (check 2) | B | | [ ] |
| 9 | `src/cli.ts` wires load → mask → replay → assess, and prints the JSON; task 1's test goes green | C | | [ ] |
| 10 | `test/invariants/`: `verdict-ignores-model-claims`, `deterministic`, `replay-no-key` (checks 3–5) | C | | [ ] |

## Spec review

## Verification

## Code review
