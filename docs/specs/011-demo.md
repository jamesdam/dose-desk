# 011. Demo tour and README

- **Issue:** #12 · **Critical:** no · **Invariants:** 9, 12 (and 2, 7, 8 kept) · **ADRs:** 0008
- **Approved:** coordinator, delegated by project owner, 2026-12-18. Decisions: 1a (terminal tour), 2a (the hand-written replay recordings, labelled, plus screenshots and the transcript), 3a (structural hygiene check in CI), and the review decisions as recorded.

## Where things stand

- **Scenes.** All three scenes in SPEC.md run today, replayed with no key.
  - Scene 1, `routine-01`, and scene 2, `hard-01`: `pnpm cli assess <case> [--answer S1-L4=<date>]` prints the assessment as JSON, 300 to 450 lines, and loads `.env`. `pnpm ui` shows both on the case screen, where the answer is given.
  - `hard-01` holds one booklet: MMR dose 2's date `03/04/2025` has two readings, and the assessment asks one question. It has no parent recollection and no earlier clinic record, and no screen switches a source on or off, though SPEC.md's scene 2 and invariant 12 describe both.
  - Scene 3: the operations view (`pnpm ui`, `?view=ops`) approves `alias:MMR-II`, and 30 cases move from needs review to settled.
- **Recordings.** One hand-authored model recording per demo case (`data/cases/*/recordings/`), keyed `hand-authored` (QUESTIONS.md, model ids): one direct answer each, with no tool call. Spec 005 left real-model and tool-calling demo recordings to this slice.
- **Evaluation.** Both measured rows of `evals/results.md` have no model in their path; variants 2 and 3 were not run. The README's "an agent that investigates messy, conflicting records" describes the design, not what the replay shows.
- **Screenshots** from a real browser: seven of the case screen and three of the operations view, in `docs/screenshots/`.
- **The README** is a stub: "Demo instructions will be added here". SPEC.md's invariant table still says "planned" for every invariant.
- **Hygiene.** A deny-list check runs locally before each commit, outside the repository. CI checks only invariant 8, by grep. Tracked files outside `data/` hold no email or home path today, and 15 NRIC/FIN-shaped synthetic ids (`T0000001A`, `T0000002B`, `T0000009Z`, `S1234567D`) in the masking tests and specs 004 and 005.

## Decisions for the human

1. **What `pnpm demo` runs.**
   - (a) **A terminal tour.** One script runs the three scenes in order and prints a short, plain summary of each:
     - `routine-01`: each line's product and date, its antigens' statuses and rules, and the plan;
     - `hard-01`: unanswered, with its question and each reading's interval and outcome, then answered 3 April, 4 March and "I don't know";
     - the operations scene: clinics and period, the counts before and after the simulated `alias:MMR-II` approval, the 30 cases it moves, the held reasons with their counts, and the time total marked as an assumption.

     It uses replay and in-process calls only: no server, no key, no network. The output is committed as `docs/demo.txt`, and a test checks it equals a fresh run. The last line says `pnpm ui` opens the same scenes on screen.
   - (b) **Start the UI** and print three URLs. Nothing runs until a person clicks, and a server is hard to check in CI.
   - (c) **Run the existing CLI commands** with headings. That is 1,500 lines of JSON, which no one reads in two minutes.
   - **Recommend (a).** It runs the scenes, as the issue asks, and its bytes are testable like `evals/results.md`. The screens stay with `pnpm ui` and the screenshots.
2. **"Recordings."**
   - (a) **What exists, labelled.** The three hand-authored replay recordings, the screenshots and `docs/demo.txt`. The README and the transcript say the model step is replayed from hand-written responses, so the demo shows the boundary and the engine, not a model's quality (checks 2, 6).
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
   - **Recommend (a) now, and (b) if the owner sets the secret.** Names of tools and vendors, the PNGs, commit messages and the PR description stay outside what (a) can see; PR B's Verification covers them (check 7).

## Outcome and checks

From a clean checkout, `pnpm install` and `pnpm demo` run the three scenes with no key. The README opens with a two-minute tour.

| # | PR | Acceptance check |
| --- | --- | --- |
| 1 | A | **Hygiene** (decision 3a), first so every later file is scanned. A test scans tracked text files outside `data/` for email addresses, absolute home-directory paths and NRIC/FIN-shaped tokens, with a probe for each that must fail. The NRIC/FIN pattern is narrowed so the repository's synthetic ids pass (the all-zero serials `T000000…` and the worked example `S1234567D`) rather than exempted by an allow-list, with a probe showing each still passes; if narrowing can't separate them, a short list of those named values, never a directory. |
| 2 | A | **The tour runs the scenes** (decision 1a). Every status, rule, date, interval and count it prints comes from the assessment or the ops payload; the script decides nothing. Status words come from `web/format.ts` (`LABELS`, `shown`), so terminal and screen say the same.<br>• `routine-01`: each line's product and date, its antigens' statuses and rules, the plan.<br>• `hard-01` unanswered: the question, and each reading from the question's alternatives with its interval and outcome (4 March, 21 days, doesn't count; 3 April, 51 days, counts). Answered 3 April, 4 March and "I don't know": status and rule only.<br>• Operations: clinics and period, counts before and after the approval, the 30 cases moved, the held reasons with counts, and the time total with "assumption" beside the minutes.<br>• **Honesty lines**, asserted by the test: scenes 1 and 2 say the model step is replayed from a hand-written model reply, one call and no tool call, not live model output; scene 3 says every case is read by code, with no model.<br>• Masked text only: the test asserts no value from the demo cases' `identity.json` appears.<br>• The last line says answers and the approval are changed live on screen with `pnpm ui`. |
| 3 | A | **Replay only** (invariant 12). The tour uses `settingsFrom({})`, as `caseApi` does, and the `demo` script passes no `--env-file`. A test runs it with `DOSE_DESK_MODE=live` and a key in the environment and gets the same transcript; a missing recording fails. **No clock date:** no run date and no approval date; the simulated approval's date is a fixed constant in the script, never printed. Dose dates, readings and earliest due dates are printed. The approval is labelled simulated. |
| 4 | A | **Deterministic transcript** (invariant 9). `pnpm demo` writes `docs/demo.txt`. A test renders it fresh and compares the bytes with the committed file before anything is written. |
| 5 | A | **Clean checkout in CI.** A new job checks out and sets up Node and pnpm only; the README's "Run it" block owns the install (`pnpm install --frozen-lockfile`) and runs `pnpm demo`. The step extracts the block marked `<!-- run-it -->` and fails unless it is found and contains `pnpm demo`; after it, `git status --porcelain` must be empty, so the clean checkout reproduced `docs/demo.txt` and rewrote no tracked file. `DOSE_DESK_MODE` is unset and there is no `.env`. The "Run it" text gives Node 22.18 or later, as `engines` does. `pnpm ui` can't run to completion in CI: Verification runs every README command, `pnpm ui` and its two views included, from a fresh clone, with the output pasted. |
| 6 | B | **README tour**, about a two-minute read, in this order:<br>• what it is, in two sentences, as "an MVP built as a forward-deployed engineering exercise"; the "agent that investigates" sentence reworded to what a one-call replay shows, the investigation named as the design;<br>• the three scenes, each with one screenshot and a line of `docs/demo.txt`. Scene 2 as built: the booklet's ambiguous date, one question, and answers that rerun the code. Beside the scenes: the model step is replayed from hand-written model replies, not live model output; the operations scene is read by code with no model;<br>• how to run it;<br>• what the evaluation shows: any figure quoted sits in the same sentence as its row name, "code-read assessment, no model", and what it returned (81 of 300 settled, 60 escalated whole); the 300 cases reuse 14 templates; the different-targets sentence quoted; variants 2 and 3 not run and why. Other numbers are linked, not restated;<br>• the invariants in one line each, linking to SPEC.md;<br>• what is designed but not built: SPEC.md scene 2's parent, earlier clinic and source switching; each spec's out-of-scope list; DESIGN.md's "Deliberately not designed"; QUESTIONS.md;<br>• the existing links, setup and licence, kept.<br>Each fact is said once and linked. SPEC.md's scene 2 sentence is corrected to what `hard-01` holds, pointing to the README's designed-but-not-built list. SPEC.md's invariant table is brought up to date, naming each test; Verification lists each named test file and shows it exists. |
| 7 | B | **Hygiene beyond the scan.** PR B's Verification records the local deny-list run over the whole tree, the branch's commit messages and the PR description (hit count only), and a look at each screenshot the README embeds. |

## Plan

- **Approach.** `src/demo.ts`, beside the CLI, calls `runCase` with `settingsFrom({})` and `opsPayload` with a fixed-date approval record. It prints fixed lines per verdict and plan, and writes `docs/demo.txt`; the `demo` script runs it, with no `--env-file`. The CI job reads the README's `<!-- run-it -->` fenced block, fails if it is missing or lacks `pnpm demo`, runs it with `bash -e`, then checks `git status --porcelain` is empty.
- **Why a script, not the CLI:** the three CLI runs print about 1,270 lines of JSON, and `pnpm cli` loads `.env`, which the demo must not.
- **Reuse:**
  - `runCase`, `settingsFrom` and `opsPayload`;
  - `LABELS` and `shown` from `web/format.ts`, for status words and dates;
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
  - **PR A, the tour:** checks 1–5; the hygiene test, `src/demo.ts`, its test, the CI job and the README's "Run it" block; about 320 lines.
  - **PR B, the README:** checks 6–7; the tour prose, SPEC.md's scene 2 sentence and invariant table; about 220 lines, most of it prose.

## Tasks

Test-first; each task has its own red and its own commit.

| # | PR | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- | --- |
| 1 | A | Hygiene scan with probes; the synthetic ids pass (check 1; `test/hygiene.test.ts`) | A1 | `no tracked text file outside data/ holds a nric`: received 18 hits, all synthetic ids (`T0000001A` …, `S1234567D`); `the synthetic id … passes` failed for all four. Email and home path passed from the start | [x] |
| 2 | A | The tour's three scenes, honesty lines and masked text, from the assessments and the ops payload (check 2; `src/demo.ts`, `test/demo.test.ts`) | A2 | with a stub returning no tour: `expected '' to contain 'S1-L3 Priorix, 14 Mar 2024…'`, and the same for scene 2's readings, scene 3's counts, the honesty lines and the last line (5 failed; the identity tests passed on empty text) | [x] |
| 3 | A | Replay forced: same transcript with `DOSE_DESK_MODE=live` and a key set (check 3) | A3 | with the settings read from the environment: `with a live mode and a key in the environment, the tour is the same` failed with `Error: Tests never use the network` (the tour called the model endpoint). The missing-recording test passed from the start | [x] |
| 4 | A | `pnpm demo` writes `docs/demo.txt`; the committed transcript matches a fresh run (check 4) | A4 | `the committed docs/demo.txt equals a fresh run`: `Error: ENOENT: no such file or directory, open 'docs/demo.txt'` | [x] |
| 5 | A | The README's "Run it" block and the clean-checkout CI job (check 5; `README.md`, `.github/workflows/ci.yml`). Red: the extraction step fails on a README without the `<!-- run-it -->` block | A5 | the step run locally on the README without the block: exit 1, `README.md has no <!-- run-it --> block that runs pnpm demo` | [x] |
| 6 | B | README tour, SPEC.md scene 2 and invariant table (checks 6, 7); documentation, so no red: the hygiene test and the CI job cover it | B1 | documentation, tested anyway: the invariant table test found no row naming a test (`expected [] to deeply equal [ 1, 2, 3, …12 ]`); on the stub README, the headings, honesty, quoted-sentence and quoted-line tests failed (`expected [ 'Run it' ] to deeply equal [ 'The demo in three scenes', …(5) ]`) | [x] |

## Spec review

Reviewed at `e00b9ae`: APPROVE WITH CHANGES, eight important findings, none critical. All resolved in this revision; the coordinator decided 1–5 for the project owner.

1. **Replay and no-model labels not checked.** Honesty is an acceptance check: the transcript (check 2, asserted) and the README (check 6) say the model step is replayed from hand-written replies, one call and no tool call, and the operations scene is read by code with no model; "an agent that investigates" is reworded.
2. **Evaluation headline readable as a model result.** Check 6: a quoted figure sits with its row name ("code-read assessment, no model") and what it returned; the 14 templates and the variants not run are stated.
3. **Scene 2 wider than `hard-01`.** The README describes `hard-01` as built; the parent, earlier clinic and source switching go under "designed but not built", and SPEC.md's scene 2 sentence is corrected (check 6).
4. **"No date" contradicted the scenes.** Check 3 now says no clock date; the 21 and 51 days come from the unanswered assessment's alternatives; the approval date is a fixed, unprinted constant (checks 2, 3).
5. **Replay inherited from the environment.** `settingsFrom({})`, no `--env-file`, and a test with `DOSE_DESK_MODE=live` and a key set (check 3).
6. **Scene 3 thinner than SPEC.md.** The tour also prints clinics and period, held reasons with counts and the time total marked as an assumption (check 2).
7. **Hygiene gaps.** The NRIC/FIN pattern is narrowed so the synthetic ids pass, the transcript test asserts no identity value appears, PR B's Verification covers what the scan can't see, and the scan moves to the front of PR A (checks 1, 2, 7).
8. **Clean-checkout job could pass empty.** The step fails without the block or `pnpm demo`, the block owns the install, `git status --porcelain` must be empty, Verification runs `pnpm ui` from a fresh clone, and the Node floor matches `engines` (check 5).

Sizes: PR A about 320 lines (was 250, with the hygiene test moved in), PR B about 220.

## Verification

**PR A**, run at `c959152` by an independent verifier from a fresh clone with no `.env`; no key.

| # | Check | Commands | Output (trimmed) | Pass/Fail |
| --- | --- | --- | --- | --- |
| 5 | README from a clean checkout | The README's run-it block, as a newcomer | Frozen install, `pnpm demo` equal to `docs/demo.txt` byte for byte, `git status --porcelain` empty. | Pass |
| 3 | Forced replay | `pnpm demo` with live mode and a dummy key exported, network denied at the process | Same output; no network call. | Pass |
| 2 | On screen | `pnpm ui` from the clone, hard-01 and the operations view in a real browser | Answers and the approval change the view live; the 30 cases move as the transcript says. | Pass |
| 1 | Hygiene probes | An email, a home path and an ID-shaped value planted in a scratch copy | The scan fails on each; passes on the real tree. | Pass |
| 2 | Newcomer reading | Read `docs/demo.txt` | No line claims live model output or a measured model result. The after-approval minutes lacked their assumption label, and the question's wording had no stated source. | Pass (both worded in `153910e`, `e5dacfb`) |

After the review fixes, at `e5dacfb`: `pnpm check` exits 0 (661 tests). The CI step, run from a fresh clone, fails when the demo is made a no-op and passes with the real one.

**PR B**, at `7388200`, checked by the coordinator and the reviewer; the run-it block is unchanged from PR A, whose clean-checkout CI job runs it on every PR.

| # | Check | Commands | Output (trimmed) | Pass/Fail |
| --- | --- | --- | --- | --- |
| 6 | README tour | Read in full against the code, `evals/results.md`, `docs/demo.txt` and the screenshots; `test/docs.test.ts`, `evals/readme.test.ts` | Order as specified; every link resolves; figures read from the results file; each quoted scene line in the transcript. Two screenshots predated the trace and the answer form. | Pass (recaptured in `b6a18cb`) |
| 7 | Hygiene | The local deny-list over the tracked tree, the branch's commit messages and the PR text; the hygiene test | No hit in text. One three-letter match inside a merged screenshot's compressed image data, whose chunks are IHDR, IDAT and IEND only: not text. | Pass |
| - | Full check | `pnpm check` | 668 tests. | Pass |

## Code review

**PR A**, reviewed at `c959152`: request changes. The transcript reproduces with live settings and the network blocked.

- A-F1: ID variants (case, separators, other prefixes) escaped the scan. Fixed in `eed6bff` (only the exact synthetic values exempt).
- A-F2: a tracked file with a non-ASCII name was skipped. Fixed in `ed5b690` (NUL-delimited file list).
- A-F3: a failure printed the matched value into CI logs. Fixed in `966ae79` (file and line only).
- A-F4: a silent demo passed CI because the transcript was already committed. Fixed in `bd58f3a` (the transcript is removed, regenerated and compared).
- A-F5: the after-approval minutes lacked their assumption label. Fixed in `153910e`.

**PR B**, reviewed at `5d6aa1c`: approve with changes.

- B-F1: two screenshots no longer matched the screen. Recaptured in `b6a18cb`.
- B-F2: the README test hard-coded its figures. Fixed in `948d57b` (read from `evals/results.md`).
- B-F3: the README didn't say variants 2 and 3 are the only rows with a model. Fixed in `5dd31e4`.
- B-F4: `docs/USERS.md` still mapped parent and earlier-clinic evidence to hard-01. Fixed in `7388200` (marked designed, not built).
