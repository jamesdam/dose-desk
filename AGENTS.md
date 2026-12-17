# Rules for coding agents

Read [docs/SPEC.md](docs/SPEC.md) first, then the [ADRs](docs/adr/), [docs/USERS.md](docs/USERS.md) (personas and lens questions) and the GitHub issue you were given.

## Process

- Follow [docs/WORKFLOW.md](docs/WORKFLOW.md). Work only on your role in the current feature (`docs/specs/NNN-name.md`). Implement only specs with a filled-in **Approved** line. Write your evidence into the spec's Verification or Review section instead of reporting only in chat.
- Stay within the assigned issue. If it turns out bigger than one reviewable PR (roughly 400 changed lines), propose a split instead of growing the PR.
- Commit only on your feature branch; never on `main`.
- Run `pnpm check` (typecheck, lint, format, tests) before every commit. It must pass.
- When something is unclear or a clinical fact is missing, write it in `QUESTIONS.md` (date, question, what you assumed) and move on. Never invent a clinical fact: a rule without a source is `proposed`.

## Build less

- **Don't over-build.** Build what the approved spec and its acceptance checks need, nothing more. No speculative options, extension points, config flags or abstractions "for later". Put future ideas in the spec's out-of-scope list or on the whiteboard.
- **Reuse before writing.** In this order, prefer:
  1. what the language and standard library already do (`node:` modules, `Intl`, `structuredClone`, and so on);
  2. features of the frameworks already in the project;
  3. a proven, maintained open-source package.

  Hand-write code only when none of these fits, and say why in the plan.
- **Dependencies still need approval.** A new package is proposed in the plan (name, why, maintenance, licence, alternatives) and in `QUESTIONS.md`, and added only once approved.
- **Don't be over-defensive.** Validate at the boundaries: input files, the model's output, user input. Trust typed internal calls. No try/catch that only rethrows or logs. No checks for states the types already rule out.

## Test-driven development

Every behaviour change follows red → green → refactor:

1. **Red.** Write one failing test for the next task in the spec. Run it, watch it fail for the expected reason, and note the failing assertion in the spec's Tasks table.
2. **Green.** Write the least code that makes it pass. Run the whole suite.
3. **Refactor.** Clean up with the tests green. No new behaviour in this step.

Commit at green, so the history shows the test and the code that answered it. Code written before its test is deleted and redone test-first. Before claiming a task is done, run the check and paste the output: "should pass" is not evidence.

## Tests

- Test through public interfaces and behaviour, not internals. Don't mock what we own; use real values and small fixtures.
- Use property-based tests (with a proven library, once approved) for invariants over many inputs, rather than hand-rolled random generators.
- Tests prove behaviour that matters: the acceptance checks, the rules (one test per rule, citing its source), the invariants, and real edge cases found in the data.
- Drop low-value tests: tests that restate the implementation, test the framework or a library, or check trivial getters and plumbing. Fewer, clearer tests beat many brittle ones. When you remove a test, say so in the commit message.
- **Never weaken an invariant test or a rule test to make a build pass.** If an invariant seems wrong, write that in `QUESTIONS.md` and stop work on that part.

## Data and privacy

- Never read or import anything from `data/expected/` outside the evaluation harness.
- Synthetic data only. No real patient data, ever.
- No personal information, and no coding-assistant or AI-vendor names, in code, docs or commit messages. Libraries we depend on are named normally.

## Style: no slop

- Keep code small and readable: code a human can explain line by line.
- Make illegal states unrepresentable with types (discriminated unions, literal types) instead of runtime checks.
- No abstraction without a second use: no interface with one implementation, no factory, strategy or config for a single case.
- Names come from the domain (dose, antigen, reading, world, assessment), not `data`, `result`, `handler` or `utils`.
- Comments explain *why*, never restate the code. No commented-out code, dead code, unused exports or TODOs without a task.
- Fail loudly. No silent fallbacks or default values that hide a missing input.
- Docs say each thing once and link to it elsewhere, instead of repeating it.
- Small commits with one logical change each. Pull requests are small, and their description says what, why and how it was verified.
