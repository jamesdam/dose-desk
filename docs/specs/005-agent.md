# 005. Agent boundary: tools, masking, budget, run log

- **Issue:** #6 · **Critical:** yes · **Invariants:** 4, 5, 7, 8, 10, 11 (and 1, 9, 12 kept) · **ADRs:** 0001, 0007, 0008, 0009, 0011
- **Approved:**

## Decisions for the human

1. **Dependencies for ADR 0009's loop.**
   - (a) `ai` 7.1.x (the provider-agnostic SDK ADR 0009 names; Apache-2.0; released weekly from github.com/vercel/ai). With it, `@ai-sdk/openai-compatible` 3.0.x as the one provider adapter (Apache-2.0, same repository; any compatible endpoint, set by URL in `.env`), and `zod` 4.x (MIT; the SDK's peer dependency, also used to validate tool inputs).
   - (b) As (a), but with one vendor's own adapter in place of the compatible one.
   - (c) No SDK: a hand-written `fetch` client for one HTTP API. This supersedes ADR 0009.
   - **Recommend (a):** the fewest packages that keep the provider configurable. The SDK ships a mock model (`ai/test`) for the fake transport and `wrapLanguageModel` for replay, so neither is hand-written. Entered in QUESTIONS.md; nothing is installed until approved.
2. **What the model may see from code's tools.** (a) Only what code has already read: masked lines, parsed date readings, knowledge entries and rule wording, never a verdict, plan or question. (b) The full assessment, so the model can explain it. **Recommend (a):** ARCHITECTURE.md keeps verdicts out of the agent box, and the model's text stays labelled commentary (invariant 2).
3. **How a recollection is known** (invariant 4). (a) The case declares each source's kind in code-read files: `booklet.txt` is S1 (documentary), `parent.txt` is S2 (recollection). A pointer into a recollection becomes a lead and never an entry. (b) The model labels lines as recollections. **Recommend (a):** code decides and the model only points (ADR 0001). A mislabelled pointer can't turn a memory into a dose.
4. **Masking step 2 without a sourced checksum.** ADR 0007 says "with checksum validation where the format has one". (a) Mask every NRIC/FIN-shaped token (`[STFGM]\d{7}[A-Z]`), valid checksum or not, and amend ADR 0007. (b) Mask only checksum-valid tokens, citing a checksum source. **Recommend (a):** over-masking only hides text from the model (code still reads the original lines), while a checksum adds an unsourced fact. The synthetic IDs (`T0000001A`) fail the checksum anyway.

## Outcome and checks

The agent runs as one bounded, masked, logged tool loop, replayed by default, and hands code only pointers, leads and proposals.

| # | PR | Acceptance check |
| --- | --- | --- |
| 1 | A | **Three masking steps on every outbound message** (system prompt, user text, tool results; invariant 7). Step 1 removes each identity value and its case- and space-normalised variants. Step 2 removes ID-shaped tokens (decision 4). Step 3 scans the final request for every identity value, ignoring case and spacing. With a fake transport (the SDK's mock model), a planted identity value that steps 1 and 2 miss blocks the call: the mock records zero calls and the case escalates `identity_leak`. |
| 2 | A | **Modes** (ADR 0008). `DOSE_DESK_MODE` = `replay` (default), `record` or `live`. Replay looks up each call by its request hash. A missing recording throws, naming the hash, and is never a live call. Record and live without `DOSE_DESK_API_KEY` fail before any network use. Tests run with an empty environment, and a test setup that makes `fetch` throw, so `pnpm check` can make no live call. |
| 3 | A | **Model calls logged** (invariant 11): one JSON line per call to `runs/<case>.jsonl` (git-ignored), with mode, request hash, model id, latency and token use. A test scans every logged request for the case's identity values. |
| 4 | B | **Tools** (table below), each with a `zod` input schema. Invalid input is returned to the model as a tool error and still counts as a step. No tool takes a path; sources are named `S1` or `S2` (invariant 8). A test asserts that no file under `src/` names `data/expected`. |
| 5 | B | **Step budget 8** (invariant 10). Every tool call counts, batched calls one each. A mock model that keeps calling tools gets 8 results, then the case escalates `step_budget` with no ninth call. |
| 6 | B | **Run log complete** (invariant 11): inputs (case, booklet hash, child, answers, travel, the full approval set as submitted), each tool call and result, knowledge versions, and the assessment's kind and verdict statuses. |
| 7 | B | **Replay keeps the demos.** `hard-01` and `routine-01` replay through the loop from re-authored recordings, with stdout byte-identical to `main`. |
| 8 | C | **Recollection → lead** (invariant 4, decision 3). A new synthetic case `lead-01` has a booklet and a `parent.txt`. A pointer into S2 appears under `leads` and gives no entry or verdict, even if the recording claims it is a dose. |
| 9 | C | **Duplicates → proposals** (invariant 5). A booklet line pair the model or `findPossibleDuplicates` names appears under `proposedLinks`. Every verdict is unchanged with or without it, and nothing is merged. |

**Tools** (names from ARCHITECTURE.md; each returns masked text and code-read facts only, decision 2):

| Tool | Input | Returns |
| --- | --- | --- |
| `getPatientRecords` | none | the case's sources: id, kind, line count |
| `readBooklet` | `source` | that source's masked lines, `S1-Ln` and text |
| `resolveAlias` | `text` | each whole-word alias in it: status, product and antigens, from the knowledge table |
| `findPossibleDuplicates` | `lines` | pairs among them with the same antigens and a shared date reading, as proposals |
| `compareEvidence` | two line ids | each line's products, date readings and the days between readings |
| `evaluateSchedule` | none | rule ids, versions, statuses and threshold wording; no verdict |
| `requestClarification` | line id, reason | logged as a proposal; code's question policy still writes the only question |
| `escalate` | reason, line ids | ends the loop; the case escalates `agent_escalated`, with the reason as commentary |

The loop ends with the model's final JSON (`entries`, `leads`, `possibleDuplicates`, `narrative`), validated as today, or at `escalate` or the budget.

## Plan

- **Approach:** `src/agent/` gains a `model.ts`:
  - It is an SDK language model per mode: replay wraps a recordings directory with `wrapLanguageModel`; record and live use the compatible adapter.
  - `mask.ts` holds the three steps.
  - `loop.ts` is the single loop of about 100 lines (ADR 0009). It calls `generateText` with the tools and counts tool calls in their `execute`. Every request passes through `mask.ts` in the model wrapper, and the loop writes the log.
  - `src/run.ts` swaps the single replayed call for the loop; `decide` is untouched.
  - Leads and proposed links are optional fields of the assessment, absent when empty, so existing outputs keep their bytes.
- **Settings:** `.env.example` lists `DOSE_DESK_MODE`, `DOSE_DESK_MODEL`, `DOSE_DESK_BASE_URL` and `DOSE_DESK_API_KEY`. `.env` is read with Node's `process.loadEnvFile` (no dotenv). The model id lives only in `.env`. Unset, it is `hand-authored`, the id the committed recordings are keyed by, so CI replays without a `.env` (QUESTIONS.md, model ids).
- **Recordings without a key:** hand-authored, one file per model call, named by the hash the CLI prints for a missing recording, as in specs 001 and 004. Record mode needs a `.env` with a key and URL. Its recordings are keyed by the real model id and are not committed here (S6).
- **Reuse:** the SDK for the loop, tool schemas, mock model and model wrapper; `zod` for tool inputs; `node:crypto` for request hashes; `process.loadEnvFile`. Hand-written: the masking steps and the budget counter. No library enforces our identity list or per-call budget.
- **Boundary:** `src/decide/` keeps its lint ban on `src/agent/` imports.
- **Split:** about 900 lines, excluding fixtures, in three linked PRs, each testable alone, risky core first:
  - **A**, masking and transport, about 300 lines;
  - **B**, loop, tools, budget and run log, about 400 lines;
  - **C**, leads and proposals, about 200 lines.
- **Out of scope:**
  - Clinic records as dose sources, and conflicts (S5b); entries stay `S1` lines.
  - Committed real-model recordings (S6).
  - Image input.
  - The UI (S4).
  - Cost in currency (tokens are logged; prices are S5d's).

## Tasks

Test-first; tasks in the same group touch disjoint files. Dependencies are added only after decision 1 is approved.

| # | PR | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- | --- |
| 1 | A | Masking steps 1–3 and the planted-identity block, with the mock model (`src/agent/mask.ts`, `test/invariants/prompts-masked.test.ts`) | A1 | | [ ] |
| 2 | A | Model client per mode: replay by hash, a missing recording throws, record and live need a key; `fetch` blocked in test setup (`src/agent/model.ts`, `.env.example`, `vitest` setup, `test/agent/model.test.ts`) | A2 | | [ ] |
| 3 | A | Model calls logged as JSON lines, every logged request scanned for identity (`src/agent/log.ts`, `test/invariants/run-logged.test.ts`) | A3 | | [ ] |
| 4 | B | Tools with `zod` inputs and code-read outputs; no paths; no `data/expected` under `src/` (`src/agent/tools.ts`, `test/agent/tools.test.ts`, `test/invariants/no-ground-truth-access.test.ts`) | B1 | | [ ] |
| 5 | B | Loop with step budget 8 (`src/agent/loop.ts`, `test/invariants/step-budget.test.ts`) | B2 | | [ ] |
| 6 | B | Run log completed with inputs, approvals, tool calls and verdicts; `run.ts` uses the loop; `hard-01` and `routine-01` recordings re-authored, stdout byte-identical (`src/run.ts`, `data/cases/*/recordings/`, `test/invariants/run-logged.test.ts`) | B3 | | [ ] |
| 7 | C | `parent.txt` as recollection source; leads (`src/decide/verify.ts`, `src/types.ts`, `data/cases/lead-01/`, `test/invariants/recollection-not-dose.test.ts`) | C1 | | [ ] |
| 8 | C | Proposed links from the model and `findPossibleDuplicates`; verdicts unchanged (`test/invariants/no-auto-merge.test.ts`) | C2 | | [ ] |

## Spec review

## Verification

## Code review
