# Rules for coding agents

Read [docs/SPEC.md](docs/SPEC.md) first, then [docs/brief.md](docs/brief.md) and [TASKS.md](TASKS.md).

- Follow [docs/WORKFLOW.md](docs/WORKFLOW.md). Work only on your role in the current feature (`docs/specs/NNN-name/`). Implement only specs whose status is `approved`. Write your evidence file (`verification.md`, `review.md`) instead of reporting only in chat.
- Commit only on your feature branch; never on `main`.
- Never weaken an invariant or a test to make a build pass. If an invariant seems wrong, write that in `QUESTIONS.md` and stop work on that part.
- Ask before adding a dependency. Write the request in `QUESTIONS.md` (package, why, alternatives).
- Run `pnpm test`, `pnpm typecheck` and `pnpm lint` before every commit. All must pass.
- Stay within the assigned task.
- When something is unclear or a clinical fact is missing, write it in `QUESTIONS.md` (date, question, what you assumed) and move on. Never invent a clinical fact: a rule without a source is `proposed`.
- Keep code small and readable. Prefer plain functions and data over frameworks.
- Never read or import anything from `data/expected/` outside the evaluation harness.
- Synthetic data only. No real patient data, ever.
- No personal information, and no tool or assistant names, in code, docs or commit messages.
