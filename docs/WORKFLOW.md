# How work is done

## Where tasks come from

GitHub issues are the task source. [TASKS.md](../TASKS.md) is only the roadmap (order, budgets, cut line) and links to them. Each issue states the outcome, the acceptance check, a size and whether it is critical.

**Sizing.** An issue should fit in one focused session (about 1–4 hours) and one reviewable PR (roughly under 400 changed lines, excluding fixtures).
- Bigger work is split into issues that each deliver something testable on its own.
- Smaller fixes are batched into one issue, so it isn't split into trivial pieces.

## Lifecycle

1. **Spec and plan** (skip for tiny, low-risk changes such as typos, docs or config). One short file, `docs/specs/NNN-name.md`, from [the template](specs/_template.md). It is decision-oriented: what you're asking the human to approve, the options and a recommendation. **About one page**; if it's longer, the issue is too big.
2. **Spec review.** A reviewer other than the author challenges the spec through the [personas' lens questions](USERS.md) and the invariants. Critical issues get a second reviewer from a different model family. The author resolves or records each point in a few lines.
3. **Human approval.** The human fills in the spec's **Approved** line. No code before that.
4. **Build test-first** on one branch and workspace per issue ([AGENTS.md](../AGENTS.md#test-driven-development)). Independent tasks can run in parallel.
5. **Verify on the real stack.** Someone other than the implementer runs each acceptance check against the running app (CLI, server and browser) and pastes the commands and output into the spec's *Verification* section.
6. **Code review.** A separate reviewer checks the diff against the spec, the invariants and the no-slop rules, and records only important findings in the spec's *Review* section. Critical issues get a second, independent review.
7. **Pull request** that closes the issue. CI (`pnpm check`) must pass. UI changes include before/after screenshots. Only a human merges into `main`.

Nobody approves their own work: the author doesn't verify, and the verifier doesn't review.
