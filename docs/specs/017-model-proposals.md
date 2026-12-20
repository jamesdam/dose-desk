# 017. The model proposes a product name; a person approves; the next run is better

- **Issue:** none (owner request, 2026-12-20) · **Critical:** yes (knowledge that changes verdicts once approved) · **Invariants:** 1, 6, 7 · **ADRs:** 0001, 0004, 0006, 0007, 0011
- **Approved:** owner, 2026-12-20, with the three recommended choices.

Today 30 generated cases are held as *Unknown product, nothing to approve*: their booklets write `Prioriks` (12) and `Varivaks` (18), which no alias matches, so nobody can act on them. A model recognises these at once. This spec closes the loop: the model **proposes** a product name with its reason and evidence, the proposal enters the product table as `proposed` (ADR 0004, 0006: proposed knowledge only flags), the medical lead **approves** on the operations view (ADR 0011, simulated), and the **next run** settles the cases it held. The model still decides nothing.

## Decisions for the human

1. **Where a proposal lives.** (a) Committed as data beside the product table, one reviewable diff per proposal; (b) computed at server start. *Recommend (a):* knowledge changes are reviewed and versioned like code.
2. **What the model may propose.** (a) Product names only; (b) also free-text patterns such as "not given"; (c) also schedule rules. *Recommend (a) now:* a name maps to a catalogue product the code already knows; (b) is the next spec; (c) never, since a rule needs a cited source.
3. **How the model is asked.** (a) A separate proposal step, one call per booklet line no alias matches, through the same masking and leak scan; (b) a new tool in the case agent, which re-records all 300 cases. *Recommend (a):* small, and only the cases whose knowledge changes are re-recorded.

## Outcome and checks

The operations view shows the model's proposals for unknown product names, with its reason and the cases behind each; approving one moves the cases it alone held to settled.

| # | Acceptance check |
| --- | --- |
| 1 | `pnpm propose` in replay writes `src/knowledge/model-proposals.json` identical to the committed file. Each proposal names a catalogue product, its text appears as a whole-token run in every line it cites, and it is no existing alias. |
| 2 | A reply naming a product outside the catalogue, text not in the line, an existing alias, or no product is not proposed; the reason is logged. One test per rejection. |
| 3 | Every proposal-step prompt is masked and leak-scanned, and its run is logged (invariants 7, 11). |
| 4 | Before approval, no verdict or plan changes on any case; the 30 cases move from *Unknown product* to *Product name awaiting approval*, marked "Proposed by the AI model" with its reason and case count. Held stays 175. |
| 5 | Approving `alias:Prioriks` (medical lead, basis) moves to settled exactly the cases it alone held; reload clears it (ADR 0011). |
| 6 | `pnpm eval` reruns with the affected cases re-recorded; critical errors stay 0 in every row; `evals/results.md` and README numbers updated. |

## Plan

- **Approach:** code lists the lines that may record a dose but match no alias (the quality check already finds them); for each, one structured model call returns `{ text, product | null, reason }`; code verifies and groups identical proposals across cases with their evidence; the result is committed as JSON and joins `ALIASES` as `proposed`, `origin: model`. The operations view's approval card shows the origin, reason and evidence.
- **Asking (from a 20 Dec probe, 8 of 8 right):** the call asks for the brand name only and for the *most likely* catalogue product, for a medical lead to review; asked "only if sure", the model declined `Varivaks`. It returned no product for `Prioriks-Tetra` (MMRV, other antigens) and an unknown brand.
- **Reuse:** the recorder/replay (ADR 0008), masking and leak scan (ADR 0007), the `ai` SDK's structured output with a zod schema, the existing approval flow.
- **New dependencies:** none.
- **Out of scope:** free-text "not given" patterns (next spec, from the 20 Dec probe); rules; persisting approvals; the agent's own notes (`requestClarification`) becoming proposals.

## Tasks

| # | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- |
| 1 | Model-proposed aliases load from JSON into the product table as `proposed`, marked as the model's | A | `TypeError: aliasesFromModel is not a function` | [x] |
| 2 | Proposal verification: the rejections (check 2) | A | `Cannot find module '../../src/agent/propose.ts'` | [x] |
| 3 | Proposal step: masked, leak-scanned, logged, recorded calls; `pnpm propose` | B | same run as task 2 | [x] |
| 4 | Record proposals; re-record affected cases; regenerate eval | C | written after recording: replay test passes; before recording it had no recordings to replay | [x] |
| 5 | Operations view: origin, reason and evidence on the approval card | D | `test/ops/payload.test.ts`: `expected undefined` for the Prioriks proposal; `web/ops.test.tsx`: no "Proposed by the AI model" text | [x] |
| 6 | README, brief, screenshots | D | `test/docs.test.ts`: the README linked `ops-model-proposal.png` before it existed | [x] |

## Spec review

## Verification

| Check | Evidence | Result |
| --- | --- | --- |
| 1 | `pnpm propose` recorded 30 lines: 29 proposals, 1 unreadable (a reply fenced in a code block, refused by the strict reader). Two names: `Prioriks` → Priorix (11 lines), `Varivaks` → VARIVAX (18 lines). `evals/propose.test.ts` replays the step and equals the committed file; no booklet line in `data/` names two products. | pass |
| 2 | `test/agent/propose.test.ts`: no product, outside the catalogue, not in the line, part of a word, prose, an existing name. | pass |
| 3 | Same file: one call per unknown line, wire body holds no identity value, one recording, log `model_call` then `proposal`; the leak scan over committed recordings reaches `data/recordings/small-proposals/`. | pass |
| 4 | All 300 code-read assessments diffed against the pre-017 tag: 30 differ, all only by the new `awaitingApproval` on the Prioriks and Varivaks entries; totals 125 / 175 / 0 unchanged. The operations view shows each card "Proposed by the AI model" with the product, reason and an example line (`web/ops.test.tsx`; the MMR-II card shows none); `docs/screenshots/ops-model-proposal.png`. | pass |
| 5 | `test/ops/rerun.test.ts`: approving `alias:Prioriks` as medical lead moves exactly the 12 cases it alone held to settled (125 → 137); the recording `docs/screenshots/ops-approval.gif` shows the same 12. Reload clearing approvals is unchanged (ADR 0011). | pass |
| 6 | The 30 affected cases recorded again (no failures). Full system: critical errors 0, settled 124, held 169, escalated 7 (5 before: gen-046 and gen-175 now also call `requestClarification` beside `answer`; both are truly held). 961 calls, $0.49. | pass |

## Code review
