# Dose Desk

Dose Desk helps clinic nurses check a child's overseas vaccination booklet against Singapore's National Childhood Immunisation Schedule (NCIS): which doses count, and what to give next.

It answers three questions a clinic asks:

1. Which of this child's overseas doses count, and what is due today?
2. When the record is ambiguous or conflicting, what can we conclude, and what one question would settle it?
3. Across our 20 clinics, why are cases held, and which fix pays off first?

**How it stays safe:** the AI reads the booklet and points at the evidence; versioned rules, each citing its source, decide; the nurse confirms. When it is unsure, it asks one question instead of guessing.

**How it gets better:** the AI model proposes what the rules don't know yet, with its reason and the lines it read; the medical lead approves it; the next run settles the cases it held. On the 300 generated cases the model proposed that `Prioriks` is Priorix and `Varivaks` is VARIVAX, and left alone the lookalikes it was tested on (an MMRV brand, an unknown brand). Approving both names moves 30 cases from held to settled, 125 to 155, and nothing is applied until a person approves ([spec 017](docs/specs/017-model-proposals.md)).

**What the model catches that code alone can't:** a booklet line that names a vaccine and a date but records no dose: `not given, child febrile`, `Next MMR … due`, `entered in error, wrong child`. On three such [trap booklets](evals/results.md#trap-lines), code alone counted the line as MMR dose 2 and settled each case with MMR complete: 3 of 3 cases wrong. The model left the line out of its answer every time, code handed each case to a person, and none was wrong ([spec 019](docs/specs/019-trap-lines.md)). The 300 generated cases have no such line, which is why the two rows below look alike.

**The evidence:** 0 critical errors on 300 synthetic cases scored against hand-labelled answers. A critical error is a confident verdict that is wrong. A case ends *settled* (decided, nothing left for a person) or *held* (waiting for a person on purpose: a possible duplicate dose, a brand name or rule awaiting the medical lead's approval, or an open date question). A case is *escalated* when it is handed to a person whole, with nothing decided.

| Row in the [evaluation](evals/results.md) | Critical errors | Settled | Held | Escalated |
| --- | --- | --- | --- | --- |
| Code-read assessment (no model): code reads every booklet line | 0 | 125 | 175 | 0 |
| Full system (variant 3): the AI reads, code decides | 0 | 124 | 169 | 7 |

Dose Desk is an MVP built as a forward-deployed engineering exercise, with a fictional customer and synthetic data. The demo replays hand-written AI replies, so it shows the rules and the safety boundary at work, not how good a model is.

**Start here (10 minutes):** the [brief](docs/brief.md), then the [reviewer's guide](docs/GUIDE.md) (where to click and what to notice) or `pnpm demo` (below), the [architecture](docs/ARCHITECTURE.md) and its trust boundaries, the [evaluation](evals/results.md), and the [founding decision](docs/adr/0001-model-points-code-decides.md): the AI points, code decides.

## The demo in three scenes

In scenes 1 and 2, the model step is replayed from hand-written model replies, not live model output: one replay per run, whose only call is the final answer. Scene 3 reads every case by code, with no model; model recordings of the generated cases are for the evaluation only. The whole tour is in [docs/demo.txt](docs/demo.txt). A click-by-click walkthrough of the screens, with screenshots, is in the [reviewer's guide](docs/GUIDE.md).

1. **Routine** (`routine-01`), question 1. A three-year-old's booklet: each brand maps to its antigens, each dose counts under a cited rule, and the plan says varicella dose 2 is due.<br>`varicella: → Due, dose 2, from 14 Jun 2024 (R3, R5)`

   ![The case screen for routine-01: three doses that count, and the plan with the trace behind varicella's due date open](docs/screenshots/case-routine-01.png)

2. **Hard case** (`hard-01`), question 2. The booklet writes MMR dose 2 as `03/04/2025`. Read as 4 March it is 21 days after dose 1 and doesn't count; read as 3 April it is 51 days after and counts. Dose Desk asks one question, and code decides the case again with each answer, "I don't know" included.<br>`read as 4 Mar 2025: 21 days after S1-L3, ⊘ Doesn't count`

   ![The case screen for hard-01: the nurse answers 4 March (doesn't count), then 3 April (counts), then I don't know (needs review), and code decides the case again each time](docs/screenshots/case-hard-01-answers.gif)

3. **Operations view**, question 3. A month of generated cases across 20 clinics: why cases are held, the time they take under labelled assumptions, and simulated approvals of brand names. `alias:MMR-II` was proposed by hand and moves 30 cases to settled; `alias:Prioriks` and `alias:Varivaks` were proposed by the AI model, which says so on their cards with its reason and a line it read. A proposed rule's card says what the schedule is silent on and what the rule would decide. The Knowledge section lists every rule, product, name and policy with its version, status and basis; [how a rule is resolved](docs/ARCHITECTURE.md#3-how-a-rule-is-resolved).<br>`30 cases moved, ? Needs review → ✓ Settled:`

   ![The approval card for alias:Prioriks: proposed by the AI model, reads as Priorix, the model's reason and a booklet line it read](docs/screenshots/ops-model-proposal.png)

   ![The operations view: the medical lead approves the AI model's proposed name alias:Prioriks, and the 12 cases it held move to settled](docs/screenshots/ops-approval.gif)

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

- **Variant 1, a perfect record.** Variant 1 is rules on a structured record built from the ground truth, with no model.
- **Code-read assessment, no model: 0 escalated.** In the code-read assessment, no model, 125 of 300 cases were settled and every one was right (no critical error); the other 175 were held for a person rather than guessed, and 0 escalated whole.
- **Full system, with the model: 7 escalated.** The model is measured in one row, Full system (variant 3), small tier, $0.10 / $0.50 per million tokens list price, replayed from committed recordings of one model run, with the 30 cases [spec 017](docs/specs/017-model-proposals.md) changed recorded again. It assessed 293 of 300 cases and escalated 7 whole, with 0 critical errors, in 961 model calls costing about $0.49 at list price. Latency and price are historical, measured once at recording. As with the code-read assessment, an assessed case can still need review. The ten cases used to choose the tier are among the 300.

The 300 cases reuse 14 templates, so they are not 300 independent examples. The booklets mix three date formats (`22/09/2025`, `2025-09-22`, `22.09.2025`); [spec 014](docs/specs/014-date-formats.md) taught the parser the last two, which had escalated 60 cases whole ([a German booklet, read](docs/screenshots/case-gen-004-iso-dates.png)).

The two rows differ in escalations because the code-read assessment assessed 7 cases that the model escalated as unreadable answers: in 7 of the model's 7 such cases it called `requestClarification` in the same turn as its final answer, which the strict answer rule refuses. Whether to allow that is an open question in [QUESTIONS.md](QUESTIONS.md). Variant 2 was not run: no switch separates the investigation policies from the decision code, and adding one would touch the decision path for a row no reader needs.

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

- **Project brief:** [docs/brief.md](docs/brief.md) · **Reviewer's guide:** [docs/GUIDE.md](docs/GUIDE.md)
- **Specification:** [docs/SPEC.md](docs/SPEC.md) · **Users and personas:** [docs/USERS.md](docs/USERS.md) · **Design:** [docs/DESIGN.md](docs/DESIGN.md) · **Tasks:** [TASKS.md](TASKS.md) · **Open questions:** [QUESTIONS.md](QUESTIONS.md)
- **Architecture:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · **Decisions:** [docs/adr/](docs/adr/README.md) · **How features are built:** [docs/WORKFLOW.md](docs/WORKFLOW.md)
- **Status:** an MVP, built in vertical slices ([TASKS.md](TASKS.md)).

> All patient data in this repository is synthetic. Dose Desk is not medical advice and makes no clinical decisions.

Licensed under the [MIT License](LICENSE).
