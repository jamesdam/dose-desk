# Tasks

In order. Each task has an acceptance check. `[overnight-ok]` tasks can run unattended; `[needs-human]` tasks need a review before moving on. `critical` / `standard` sets the review depth ([WORKFLOW.md](docs/WORKFLOW.md#criticality)). From T2 on, each task is built as a feature under `docs/specs/`.

> **Status note.** Draft code already exists for parts of T2 and T5. It was written before this spec: `rules/*.json`, `src/domain/`, `src/rules/`, `test/`. It includes the date parser that keeps every reading, the ambiguity mechanism, and tests for invariants 3, 6 and 9. It is kept as a starting point. T2 and T5 rework it to match SPEC.md (typed knowledge modules, rule IDs R1–R7/P1–P3, `unsupported` status, approver field). Known fixes are listed under each task.

- [x] **T1 Scaffold.** `standard` TypeScript, Node 22, pnpm, vitest, eslint/prettier. *Check:* `pnpm test`, `pnpm typecheck` and `pnpm lint` pass. `[overnight-ok]`

- [ ] **T2 Knowledge.** `critical` Covers:
  - vaccines and antigens;
  - products and aliases: Priorix, M-M-R II, ProQuad, Priorix-Tetra, Varivax, Varilrix, plus a few regional or local names marked as aliases needing approval;
  - NCIS rules with citations;
  - two investigation policies.

  Rule unit tests are written from the NCIS text. *Check:* every rule and product has source, version, status and approver, and loading fails otherwise. Each rule has at least one test quoting its source. `[needs-human: every rule is reviewed]`
  - Move `rules/*.json` into typed modules under `src/knowledge/`.
  - Add R7 (MOH, 6–11-month MMR dose) once its source link is confirmed.
  - Make grace per rule, not one global switch (CDSi model).
  - Add an approval basis beyond the NCIS ("MOH statement", "clinic policy") with approver and date, so an approved rule that isn't quoted from the NCIS can still load.
  - Products get optional standard codes (CVX, SNOMED CT, ATC, WHO prequalification ID). A consistency test checks antigens against the codes.
  - Whole-word alias matching, so "MR" doesn't match "Mr".

- [ ] **T3 Synthetic data and seeded corruption.** `standard` Covers:
  - about 300 overseas-record cases across 20 clinics over one month;
  - booklet text in mixed languages and date formats;
  - injected problems: ambiguous dates, unknown aliases, duplicate entries, conflicting clinic records, missing lot numbers, parent recollections;
  - ground truth in `data/expected/`, never loaded at runtime.

  *Check:* the same seed gives byte-identical files (test). Every injected problem is recorded in ground truth. Includes the named demo cases `routine-01`, `hard-01`, `hard-01-unknown` and `ops-approve-01`. `[overnight-ok]`

- [ ] **T4 Data layer.** `standard` Adapters, normalisation, duplicate proposals, conflict detection, a data-quality report. *Check:* one test per injected problem type. No code path merges records. `[overnight-ok]`

- [ ] **T5 Assessment engine.** `critical` A typed result from evidence plus approved rules. *Check:* invariants 1, 3, 6 and 9 tested; the adapted CDSi MMR/VAR cases pass or are labelled as Singapore deviations. `[needs-human review]`
  - Mark doses beyond the series as extra, not "dose 3 of 2".
  - Choose the month-end date convention (QUESTIONS.md).

- [ ] **T6 Agent and tools.** `critical` Step budget, masking, run log, replay mode. Framework: try Mastra for at most one hour. If the agent and tools aren't working by then, use plain TypeScript with the Vercel AI SDK tool calling. The model is configurable via `.env`; `.env.example` is provided. *Check:* invariants 2, 4, 5, 7, 8, 10, 11 and 12 tested. `[needs-human]`

- [ ] **T7 Eval harness.** `standard` Three variants; a metrics table in `evals/results.md`; failures listed. *Check:* the table reports critical errors (n), abstention, questions asked, latency and cost per variant. `[overnight-ok]`

- [ ] **T8 Demo UI.** `standard` Split screen (evidence | investigation steps | assessment), plus the operations view; minimal styling. *Check:* every date and status on screen comes from the assessment object; limits are visible in the UI. `[overnight-ok after T6]`

- [ ] **T9 Recorded responses** `standard` for the three demo scenarios. *Check:* `pnpm demo` works with no API key, and a missing recording fails loudly. `[overnight-ok]`

- [ ] **T10 README.** `standard` A one-command run (replay and live), an architecture sketch, and what is designed but not built. `[needs-human final pass]`
