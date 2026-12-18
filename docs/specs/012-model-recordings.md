# 012. Model recordings and the full-system row

- **Issue:** none yet (follows #11; the project owner provided an endpoint key and a $50 budget) · **Critical:** yes (the model step and the evaluation's headline) · **Invariants:** 7, 9, 10, 11, 12 (and 1, 8 kept) · **ADRs:** 0001, 0007, 0008, 0009
- **Approved:**

## Where things stand

- **The model has never been measured.** `evals/results.md` runs two rows with no model; variants 2 and 3 are "not run" because the 300 generated cases have no recordings.
- **The pilot** (coordinator, 10 generated cases, record mode, current prompt, no code change) assessed 2–3 of 10 cases at every tier, against 7 of 10 for the code-read assessment. Every failure failed safe: the case went to a person.

  | Tier | List price in / out per MTok | Assessed | Main escalations | Calls / case | Cost / case |
  | --- | --- | --- | --- | --- | --- |
  | small | $0.10 / $0.50 | 3 / 10 | `agent_escalated` 3, `answer_unreadable` 2 | 3.6 | $0.0016 |
  | mid | $2 / $10 | 2 / 10 | `step_budget` 6 | 3.8 | $0.027 |
  | large | $4 / $20 | 2 / 10 | `answer_unreadable` 6 | 3.6 | $0.053 |

  The failures are the answer contract, not reading:
  1. the final JSON comes fenced or after a sentence, and the strict parse refuses it;
  2. models issue 9–10 tool calls in parallel and cross the 8-call budget (invariant 10);
  3. the small model calls `escalate` to say the record is fine;
  4. record mode fails `write_failed`, because a generated case has no `recordings/` folder.
- **Model ids.** The replay key hashes `DOSE_DESK_MODEL`. Committed files may not name a model or vendor (AGENTS.md); QUESTIONS.md's two "model ids" entries left this open.
- **Where recordings live.** Each demo case keeps them in `data/cases/<case>/recordings/`. The generated cases can't: `evals/committed.test.ts` requires `data/generated/` to hold exactly what the generator writes.

## Decisions for the human

1. **Keeping the model's name out of committed files.**
   - (a) **A label, separate from the endpoint id.** `DOSE_DESK_MODEL` becomes a neutral label (`hand-authored`, `small`, `mid`, `large`): it is what the hash, the recordings' folder, the run log and the results name. A new `DOSE_DESK_ENDPOINT_MODEL`, read only in record and live mode and only from local `.env`, is the id sent to the endpoint. Record and live fail without it. The response schema already strips the provider's metadata, so a recording never holds the endpoint id.
   - (b) Hash the endpoint id and rename the files afterwards. Two names for one recording, and replay can't check which.
   - **Recommend (a):** one more variable, and the endpoint id is never hashed, logged or written. It resolves both QUESTIONS.md entries.
2. **The answer contract** (pilot failures 1–3).
   - (a) **A final-answer tool.** An `answer` tool whose input schema is the `Answer` schema already in `loop.ts`, with no `execute`, like `escalate`. Calling it ends the loop; its input is parsed strictly as today, and a reply that ends in text alone escalates `answer_unreadable`. Nothing strips fences or repairs JSON. Two prompt lines: "You have 8 tool calls in all, `answer` included; most records need two or three, one at a time." and "Finish by calling `answer`." `escalate`'s description becomes: "Only when the record cannot be read safely. Never to say the record is fine: to finish, call `answer`."
   - (b) The SDK's structured output alongside tools. It depends on each endpoint's support for a response format together with tools, which the project's one endpoint adapter can't promise.
   - (c) Loosen the parse to strip fences and prose. It repairs model output, which spec 005 (B-F3) ruled out.
   - **Recommend (a):** it fits ADR 0009's one loop, and the answer is a tool call checked against the same schema. `answer` counts toward the 8 calls, as invariant 10 counts every call. Whether it fixes the pilot's failures is measured, not assumed (check 5).
3. **The full-system row's latency.** Replay has no latency.
   - (a) **A small committed summary.** The recording run's logs are summarised once into `data/recordings/<label>/summary.json`: tier, list price, recording date, cases, model calls, and the median and 90th-percentile latency per case. `pnpm eval` reads it as an input, so the committed-equals-fresh test stays exact.
   - (b) "Measured once at recording", in prose only. Nothing checks it.
   - **Recommend (a):** about 40 lines. It is also the one place the tier and price are written, which the row's name reads.

Settled without a decision:
- **Variant 2 stays not run.** No switch separates the investigation policies from `decide`. Adding one touches the decision path for a row no reader needs, and a second recording run.
- **Where recordings live.** All of them go to `data/recordings/<label>/<case>/<hash>.json`. The three demo recordings move to `data/recordings/hand-authored/`. `Agent` gains a `recordings` root, as it has `runs`. Record mode creates the folder.

## Outcome and checks

The evaluation has a full-system row: the 300 generated cases replayed from committed recordings of one model tier, scored by the existing scorer, with calls, tokens, cost at list price and recorded latency, and no model named.

| # | PR | Acceptance check |
| --- | --- | --- |
| 1 | A | **Label and endpoint id** (decision 1a). Record and live send `DOSE_DESK_ENDPOINT_MODEL` and hash, log and file under `DOSE_DESK_MODEL`. Either mode without the endpoint id fails before any call. Replay needs neither. A recorded reply holds no endpoint id. |
| 2 | A | **Record mode creates the folder** (pilot failure 4). Recording a case with no recordings folder writes `data/recordings/<label>/<case>/<hash>.json`, creating the folders. |
| 3 | A | **The answer contract** (decision 2a). The loop ends at `answer`, and its input is parsed strictly: a valid answer is assessed; text alone, fenced JSON or a malformed `answer` escalates `answer_unreadable`. `answer` counts toward the 8 calls, so 8 queries then `answer` escalates `step_budget`. `escalate` and the prompt carry the new wording. |
| 4 | A | **The demo still replays** (invariant 12). The three hand-written recordings are rewritten as one `answer` call each. Each file is written under the hash the replay miss names, as specs 001 and 004 did, at `data/recordings/hand-authored/<case>/`. `pnpm demo`, `docs/demo.txt` and the screen give the same verdicts. The honesty line changes to "one call, whose only tool call is the final answer", in the transcript, README and their tests. The masking and leak tests pass unchanged. |
| 5 | — | **The paid pilot slice** (coordinator, key in local `.env`, not committed). The same 10 cases as the pilot, at the small and mid tiers (large optional), with the fix. The spec's Verification gets a table in the pilot's columns, beside the pre-fix numbers. The tier for the full run is the one with the most cases assessed and no critical error on the slice; a tie goes to the cheaper. |
| 6 | B | **The full-system row.** `pnpm eval` replays every generated case under the chosen label, with `settingsFrom` forced to replay, and scores it with the existing scorer. The row also reports model calls and input and output tokens (from the recordings' usage, through the run log), and cost at the summary's list price. Latency per case comes from `summary.json`. The row is named by tier and price ("Full system (variant 3), mid tier, $2 / $10 per MTok list price"), never by model. A missing recording fails the run; it is never shown as "not run". |
| 7 | B | **Honest and reproducible.** The committed `evals/results.md` equals a fresh run. `evals/no-model.test.ts` still proves the two code rows build no model, and a test proves the full-system row builds models in replay only. The README and the results page say what the row shows, its escalations included, and that variant 2 was not run and why. |
| 8 | B | **Committed recordings are clean.** A test scans every recording under `data/recordings/` against its own case's identity with the existing leak scan. The coordinator also runs the local deny-list over the recordings before committing (count only). |

## Plan

- **The paid run** (coordinator only):
  1. After PR A merges, record the 10-case slice at each tier into a scratch recordings root (check 5): about $0.30 for small and mid, $0.55 more for large.
  2. Record all 300 generated cases at the chosen tier into `data/recordings/<tier>/`. At the pilot's 3.6–3.8 calls per case that is about $0.50 (small), $8 (mid) or $16 (large).
  3. Track spend from the logged usage after each batch of 50 cases, and stop at $50 total, the pilot's $0.82 included.
  4. Run the leak scan and the deny-list over the new files, then write `summary.json` from the run's logs.
- **Repo size:** about 1,100 recordings of 1–3 KB, roughly 2–3 MB, in one folder per case. Recordings are data and don't count toward the PR's 400 lines.
- **Reuse:** the SDK's tool definition for `answer` (zod schema, no `execute`); `node:fs` `mkdirSync` with `recursive`; the existing scorer, run log, leak scan and results renderer. Hand-written: the summary reader and the row's totals, a few lines each.
- **New dependencies:** none.
- **Out of scope:** variant 2; recording more than one tier in full; live calls in CI; prompt tuning beyond the two lines above; any change to the code that decides.
- **Split:**
  - **PR A, the contract:** checks 1–4, about 300 lines, most of it tests and the moved recordings' paths.
  - **The paid steps:** check 5, recorded in this spec's Verification between the two PRs.
  - **PR B, the row:** checks 6–8, about 300 lines plus the recordings and `summary.json`, which are data.

## Tasks

Test-first; each task has its own red and its own commit.

| # | PR | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- | --- |
| 1 | A | Label and endpoint id in `settingsFrom` and the adapter (check 1; `src/agent/model.ts`, `test/agent/model.test.ts`) | A1 | | [ ] |
| 2 | A | Recordings root on `Agent`, `data/recordings/<label>/<case>/`, created in record mode; demo recordings moved (check 2; `src/run.ts`, callers, `test/cli.ts`) | A2 | | [ ] |
| 3 | A | The `answer` tool, strict parse of its input, prompt and `escalate` wording; `answer` counts toward the budget (check 3; `src/agent/loop.ts`, `src/agent/tools.ts`, `test/invariants/step-budget.test.ts`) | A3 | | [ ] |
| 4 | A | Hand-written recordings rewritten as `answer` calls under their new hashes; transcript, README and honesty tests updated (check 4) | A4 | | [ ] |
| 5 | B | Recording leak test over `data/recordings/` (check 8; `test/invariants/responses-scanned.test.ts`) | B1 | | [ ] |
| 6 | B | `summary.json` written from a recording run's logs, and read as the row's tier, price and latency (check 6; `evals/recording-summary.ts`) | B2 | | [ ] |
| 7 | B | The full-system row: replay, score, calls, tokens, cost; no-model tests kept (checks 6, 7; `evals/results.ts`, `evals/no-model.test.ts`) | B3 | | [ ] |
| 8 | B | The recordings, `summary.json`, `evals/results.md` and the README's evaluation section committed together (checks 6–8) | B4 | | [ ] |

## Spec review

## Verification

## Code review
