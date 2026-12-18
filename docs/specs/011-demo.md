# 011. Demo tour and README

- **Issue:** #12 · **Critical:** no · **Invariants:** 9, 12 (and 2, 7, 8 kept) · **ADRs:** 0008
- **Approved:**

## Where things stand

- **Scenes.** All three scenes in SPEC.md run today, replayed with no key.
  - Scene 1, `routine-01`, and scene 2, `hard-01`: `pnpm cli assess <case> [--answer S1-L4=<date>]` prints the assessment as JSON, 300 to 450 lines. `pnpm ui` shows both on the case screen, where the answer is given.
  - Scene 3: the operations view (`pnpm ui`, `?view=ops`) approves `alias:MMR-II`, and 30 cases move from needs review to settled.
- **Recordings.** One hand-authored model recording per demo case (`data/cases/*/recordings/`), keyed `hand-authored` (QUESTIONS.md, model ids). Spec 005 left real-model and tool-calling demo recordings to this slice.
- **Screenshots** from a real browser: seven of the case screen and three of the operations view, in `docs/screenshots/`.
- **The README** is a stub: "Demo instructions will be added here". SPEC.md's invariant table still says "planned" for every invariant.
- **Hygiene.** A deny-list check runs locally before each commit, outside the repository. CI checks only invariant 8, by grep.

## Decisions for the human

1. **What `pnpm demo` runs.**
   - (a) **A terminal tour.** One script runs the three scenes in order and prints a short, plain summary of each:
     - `routine-01`: each line's product and date, its antigens' statuses and rules, and the plan;
     - `hard-01`: unanswered, with its question, then answered 3 April, 4 March and "I don't know";
     - the operations counts before and after the simulated `alias:MMR-II` approval, and the 30 cases it moves.

     It uses replay and in-process calls only: no server, no key, no network. The output is committed as `docs/demo.txt`, and a test checks it equals a fresh run. The last line says `pnpm ui` opens the same scenes on screen.
   - (b) **Start the UI** and print three URLs. Nothing runs until a person clicks, and a server is hard to check in CI.
   - (c) **Run the existing CLI commands** with headings. That is 1,500 lines of JSON, which no one reads in two minutes.
   - **Recommend (a).** It runs the scenes, as the issue asks, and its bytes are testable like `evals/results.md`. The screens stay with `pnpm ui` and the screenshots.
2. **"Recordings."**
   - (a) **What exists, labelled.** The three hand-authored replay recordings, the screenshots and `docs/demo.txt`. The README says the model step is replayed from hand-written responses, so the demo shows the boundary and the engine, not a model's quality.
   - (b) **Record a real model once for the three demo cases.** **Needs the project owner:** a key and spend, masked synthetic text leaves the machine, and the recordings need the committed-recording leak scan.
   - (c) **Hand-author tool-calling recordings** for `hard-01`, so the replay shows the agent's steps. This is slow to write, and the screen doesn't show tool calls.
   - **Recommend (a).** Video and GIF are out: they can't be diffed or scanned for leaks, and the screenshots carry the same content.
3. **Hygiene in CI.** A deny-list of names can't be committed without committing the names.
   - (a) **A committed check for structural leaks** in tracked text files outside `data/`, run in `pnpm check`:
     - email addresses;
     - absolute home-directory paths;
     - NRIC/FIN-shaped tokens.
   - (b) **As (a), plus a CI step reading a deny-list from a repository secret.** **Needs the project owner** to create the secret.
   - (c) Nothing beyond the local check and review.
   - **Recommend (a) now, and (b) if the owner sets the secret.** Names of tools and vendors stay a review item: the local check covers commits, and the README is the place they would hurt most.

## Outcome and checks

From a clean checkout, `pnpm install` and `pnpm demo` run the three scenes with no key. The README opens with a two-minute tour.

| # | PR | Acceptance check |
| --- | --- | --- |
| 1 | A | **The tour runs the scenes** (decision 1a): `routine-01`, `hard-01` four ways (unanswered with its question, 3 April, 4 March, "I don't know"), and the operations counts before and after the approval, with the 30 cases moved. Each status and rule it prints comes from the assessment or the ops payload; the script decides nothing. |
| 2 | A | **Replay only** (invariant 12). It runs with no `.env` and makes no model call beyond the committed recordings: `fetch` is blocked as in the test setup, and a missing recording fails. The approval is labelled simulated, and the output holds no date, so it doesn't depend on the day. |
| 3 | A | **Deterministic transcript** (invariant 9). `pnpm demo` writes `docs/demo.txt`. A test renders it fresh and compares the bytes with the committed file before anything is written. |
| 4 | A | **Clean checkout in CI.** A new job checks out, runs `pnpm install --frozen-lockfile`, then runs the README's "Run it" block, extracted from the README itself so the two can't drift. `DOSE_DESK_MODE` is unset and there is no `.env`. |
| 5 | B | **README tour**, about a two-minute read, in this order:<br>• what it is, in two sentences, as "an MVP built as a forward-deployed engineering exercise";<br>• the three scenes, each with one screenshot and a line of `docs/demo.txt`;<br>• how to run it;<br>• what the evaluation shows: the headline, the different-targets sentence quoted, and the model rows not run and why;<br>• the invariants in one line each, linking to SPEC.md;<br>• what is designed but not built, linking to each spec's out-of-scope list, DESIGN.md's "Deliberately not designed" and QUESTIONS.md;<br>• the existing links, setup and licence, kept.<br>Each fact is said once and linked. SPEC.md's invariant table is brought up to date, naming each test. |
| 6 | B | **Hygiene** (decision 3a). A test scans tracked text files outside `data/` for emails, absolute home paths and NRIC/FIN shapes, with a probe for each. The README and every new file pass. |

## Plan

- **Approach.** `src/demo.ts`, beside the CLI, calls `runCase` in replay and `opsPayload`. It prints fixed lines per verdict and plan, and writes `docs/demo.txt`; the `demo` script runs it. The CI job reads the README's `<!-- run-it -->` fenced block and runs it with `bash -e`.
- **Reuse:**
  - `runCase`, `settingsFrom` and `opsPayload`;
  - `node:fs`;
  - the transcript test pattern of `evals/results.md`;
  - GitHub Actions' checkout as the clean checkout.
  - Hand-written: the plain summary, since the CLI prints JSON and the screen is React.
- **New dependencies:** none.
- **Out of scope:**
  - real-model and tool-calling recordings (decisions 2b, 2c);
  - video or GIF;
  - new screenshots, unless a screen changed;
  - the deny-list secret (decision 3b);
  - hosting the UI.
- **Split** (`docs/demo.txt` excluded):
  - **PR A, the tour:** checks 1–4; `src/demo.ts`, its test, the CI job and the README's "Run it" block; about 250 lines.
  - **PR B, the README:** checks 5–6; the tour prose, the SPEC.md invariant table and the hygiene test; about 250 lines, most of it prose.

## Tasks

Test-first; each task has its own red and its own commit.

| # | PR | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- | --- |
| 1 | A | The tour's three scenes from the assessments and the ops payload (checks 1, 2; `src/demo.ts`, `test/demo.test.ts`) | A1 | | [ ] |
| 2 | A | `pnpm demo` writes `docs/demo.txt`; the committed transcript matches a fresh run (check 3) | A2 | | [ ] |
| 3 | A | The README's "Run it" block and the clean-checkout CI job (check 4; `README.md`, `.github/workflows/ci.yml`) | A3 | | [ ] |
| 4 | B | Hygiene scan with probes (check 6; `test/hygiene.test.ts`) | B1 | | [ ] |
| 5 | B | README tour and SPEC.md invariant table (check 5); documentation, so no red: the hygiene test and the CI job cover it | B2 | | [ ] |

## Spec review

## Verification

## Code review
