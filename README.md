# Dose Desk

An assistant that helps clinic nurses verify overseas vaccination records against Singapore's National Childhood Immunisation Schedule and plan catch-up doses.

Dose Desk is an MVP built as a forward-deployed engineering exercise, with a fictional customer and synthetic data. Its design has an agent point at evidence in messy, conflicting records while deterministic, versioned rules decide what the schedule allows; the demo shows that boundary and the rules at work, not a model's quality.

## The demo in three scenes

In scenes 1 and 2, the model step is replayed from hand-written model replies, not live model output: one replay per run, whose only call is the final answer. Scene 3 reads every case by code, with no model; model recordings of the generated cases are for the evaluation only. The whole tour is in [docs/demo.txt](docs/demo.txt).

1. **Routine** (`routine-01`). A two-year-old's booklet: each brand maps to its antigens, each dose counts under a cited rule, and the plan says varicella dose 2 is due.<br>`varicella: → Due, dose 2, from 14 Jun 2024 (R3, R5)`

   ![The case screen for routine-01: three doses that count, and the plan with the trace behind varicella's due date open](docs/screenshots/case-routine-01.png)

2. **Hard case** (`hard-01`). The booklet writes MMR dose 2 as `03/04/2025`. Read as 4 March it is 21 days after dose 1 and doesn't count; read as 3 April it is 51 days after and counts. Dose Desk asks one question, and code decides the case again with each answer, "I don't know" included.<br>`read as 4 Mar 2025: 21 days after S1-L3, ⊘ Doesn't count`

   ![The case screen for hard-01: dose 2 needs review, with the trace of both readings open and the question waiting for an answer](docs/screenshots/case-hard-01.png)

3. **Operations view.** A month of generated cases across 20 clinics: why cases are held, the time they take under labelled assumptions, and a simulated approval of one brand mapping (`alias:MMR-II`) that moves 30 cases to settled.<br>`30 cases moved, ? Needs review → ✓ Settled:`

   ![The operations view after the approval](docs/screenshots/ops-after-approval.png)

## Run it

Node 22.18 or later and pnpm. No key and no `.env`: the demo replays the committed recordings.

<!-- run-it -->
```sh
pnpm install --frozen-lockfile
pnpm demo
```

`pnpm demo` prints the three scenes and writes them to [docs/demo.txt](docs/demo.txt). `pnpm ui` opens the same scenes on screen at the address it prints, where answers and the approval are changed live; add `?view=ops` for the operations view. `pnpm check` runs the typecheck, lint, format check and tests.

`pnpm eval` re-scores the 300 generated cases offline and writes [evals/results.md](evals/results.md).

`pnpm --silent cli assess <case>` and `pnpm --silent cli quality [<case>]` print JSON for other tools; `--silent` leaves out pnpm's own lines, so an error is exactly one line on stderr. `assess` reads `data/cases` by default; for the generated cases add `--cases data/generated`, and replay the committed recordings with `DOSE_DESK_MODEL=small pnpm --silent cli assess gen-037 --cases data/generated --recordings data/recordings`. Other options: `--approvals <file>`, `--answer S1-L<n>=YYYY-MM-DD` (or `"S1-L<n>=I don't know"`), `--travel S1-L<n>`, `--runs <dir>`; `quality` takes only `--cases`. Bad input prints one line and exits 1; a usage mistake (a missing or extra argument, or an option the command doesn't take) prints one usage line and exits 2.

## What the evaluation shows

[evals/results.md](evals/results.md) scores 300 synthetic cases against hand-labelled ground truth:

> Variant 1 reads a perfect structured record and the code-read assessment reads the corrupted booklets; their targets differ, so this table does not show a performance gain.

Variant 1 is rules on a structured record built from the ground truth, with no model. In the code-read assessment, no model, 81 of 300 cases were settled, 60 escalated whole and the rest held for review, with no critical error (a wrong confident verdict). The 300 cases reuse 14 templates, so they are not 300 independent examples.

The model is measured in one row, Full system (variant 3), small tier, $0.10 / $0.50 per million tokens list price, replayed from committed recordings of one model run. It assessed 232 of 300 cases and escalated 68 whole, with 0 critical errors, in 974 model calls costing about $0.49 at list price. Latency and price are historical, measured once at recording. As with the code-read assessment, an assessed case can still need review. The ten cases used to choose the tier are among the 300. The code-read assessment assessed 8 cases that the model escalated as unreadable answers: in 10 of the model's 11 such cases it called `requestClarification` in the same turn as its final answer, which the strict answer rule refuses, and the other spent its eight calls without answering. Whether to allow that is an open question in [QUESTIONS.md](QUESTIONS.md). Variant 2 was not run: no switch separates the investigation policies from the decision code, and adding one would touch the decision path for a row no reader needs.

## Invariants

Each has an automated test; [SPEC.md](docs/SPEC.md#invariants) gives the detail and names the tests.

1. Code decides the verdict; the model only points at evidence.
2. Every displayed fact cites its source.
3. Never guess: an ambiguous fact that would change a verdict gives "needs review" and one question.
4. A parent's recollection is a lead, never a dose.
5. No automatic patient merge.
6. Only approved rules affect verdicts; a proposed one only flags.
7. The model never sees patient names or IDs.
8. Runtime code never reads ground truth.
9. Same inputs, same assessment, byte for byte.
10. The agent has a budget of 8 tool calls per case.
11. Every run is logged.
12. The demo runs with no API key, from recorded replies.

## Designed but not built

- In scene 2: a parent's recollection and an earlier clinic's record that disagree with the booklet, and switching a source on or off. (`lead-01` shows a recollection as a lead.)
- In the demo, recordings of a real model and multi-step investigation: replays that query the record before the final answer ([spec 011](docs/specs/011-demo.md), decision 2).
- Each spec's out-of-scope list, in [docs/specs/](docs/specs/).
- What the screens leave out: [Deliberately not designed](docs/DESIGN.md#deliberately-not-designed).
- Open questions and the assumptions made meanwhile: [QUESTIONS.md](QUESTIONS.md).

## Project documents

- **Project brief:** [docs/brief.md](docs/brief.md)
- **Specification:** [docs/SPEC.md](docs/SPEC.md) · **Users and personas:** [docs/USERS.md](docs/USERS.md) · **Design:** [docs/DESIGN.md](docs/DESIGN.md) · **Tasks:** [TASKS.md](TASKS.md) · **Open questions:** [QUESTIONS.md](QUESTIONS.md)
- **Architecture:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · **Decisions:** [docs/adr/](docs/adr/README.md) · **How features are built:** [docs/WORKFLOW.md](docs/WORKFLOW.md)
- **Status:** an MVP, built in vertical slices ([TASKS.md](TASKS.md)).

> All patient data in this repository is synthetic. Dose Desk is not medical advice and makes no clinical decisions.

Licensed under the [MIT License](LICENSE).
