# How features are built

1. **Spec first.** Each task in [TASKS.md](../TASKS.md) gets one file, `docs/specs/NNN-name.md` (from [the template](specs/_template.md)): why, requirements, acceptance checks, plan, tasks. No code until a human approves it. Approval is a line in the file, separate from progress.
2. **One branch and workspace per feature.** Implementers work test-first ([AGENTS.md](../AGENTS.md#test-driven-development)). Independent tasks can run in parallel.
3. **Verify on the real stack.** Someone other than the implementer runs each acceptance check against the running app and pastes the commands and output into the spec's *Verification* section.
4. **Review.** A separate reviewer checks the diff against the spec, the invariants and the no-slop rules, and records only important findings in the spec's *Review* section. Critical tasks (marked in TASKS.md) get a second, independent review.
5. **Merge by pull request.** CI (`pnpm check`) must pass. Only a human merges into `main`.

Nobody approves their own work: the author doesn't verify, and the verifier doesn't review.
