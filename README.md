# Dose Desk

An assistant that helps clinic nurses verify overseas vaccination records against Singapore's National Childhood Immunisation Schedule and plan catch-up doses.

Dose Desk is an MVP built as a forward-deployed engineering exercise: a fictional customer, synthetic data, and a working demo of an agent that investigates messy, conflicting records while deterministic, versioned rules decide what the schedule allows.

- **Project brief:** [docs/brief.md](docs/brief.md)
- **Specification:** [docs/SPEC.md](docs/SPEC.md) · **Users and personas:** [docs/USERS.md](docs/USERS.md) · **Design:** [docs/DESIGN.md](docs/DESIGN.md) · **Tasks:** [TASKS.md](TASKS.md) · **Open questions:** [QUESTIONS.md](QUESTIONS.md)
- **Architecture:** [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) · **Decisions:** [docs/adr/](docs/adr/README.md) · **How features are built:** [docs/WORKFLOW.md](docs/WORKFLOW.md)
- **Status:** work in progress, in vertical slices ([TASKS.md](TASKS.md)). Setup and the demo: [Run it](#run-it).

## Run it

Node 22.18 or later and pnpm. No key and no `.env`: the demo replays the committed recordings.

<!-- run-it -->
```sh
pnpm install --frozen-lockfile
pnpm demo
```

`pnpm demo` prints the three scenes and writes them to [docs/demo.txt](docs/demo.txt). `pnpm ui` opens the same scenes on screen at the address it prints; add `?view=ops` for the operations view. `pnpm check` runs the typecheck, lint, format check and tests.

> All patient data in this repository is synthetic. Dose Desk is not medical advice and makes no clinical decisions.

Licensed under the [MIT License](LICENSE).
