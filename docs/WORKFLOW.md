# Engineering workflow

How features get built. It's designed so a reviewer can trace every line of code back to an approved spec, an ADR and an invariant, and so no single agent or person both writes and approves the same thing.

## Principles

- **One feature at a time, one isolated workspace per feature.** Each feature gets its own branch and working copy, so parallel work inside a feature never touches `main`.
- **Spec before code.** Nothing is implemented until its spec and plan are approved by a human.
- **Separation of duties.** The agent that writes the code doesn't verify it, and the agent that verifies it doesn't review it.
- **Independent second opinions on critical work.** Rules, the engine, masking and anything an invariant guards get a different model family for consulting, verifying and reviewing.
- **Evidence over assertions.** Every gate produces a file in the feature folder that a human can read.

## Roles

| Role | Does | Never |
| --- | --- | --- |
| **Coordinator** | Picks the next task from TASKS.md, opens the feature workspace, dispatches the other roles, routes questions to the human | Writes feature code |
| **Spec author** | Writes `spec.md`, `plan.md` and `tasks.md` from SPEC.md, the ADRs and QUESTIONS.md; consults a second agent on the plan | Starts implementing |
| **Consultant** | Challenges the plan: missing cases, invariant risks, simpler designs | Edits the spec directly |
| **Implementers** | Build the tasks in `tasks.md`, test-first. Can run in parallel when the tasks touch disjoint files | Change the spec, weaken a test, add a dependency without asking |
| **Verifier** | Runs the real local stack (tests, CLI, server, browser) against the acceptance checks; writes `verification.md` with commands and output | Fixes code (reports instead) |
| **Reviewer** | Reviews the diff for correctness, invariant compliance, ADR compliance, simplicity and public-repo hygiene; writes `review.md` | Approves its own fixes |
| **Human** | Approves specs and plans, answers clinical and policy questions, merges | Is bypassed |

## Lifecycle of a feature

```mermaid
flowchart TD
  A["Coordinator picks next task<br/>(TASKS.md)"] --> B["New isolated workspace<br/>branch feat/NNN-name"]
  B --> C["Spec author drafts<br/>spec.md · plan.md · tasks.md"]
  C --> D["Consultant challenges the plan<br/>(different model family if critical)"]
  D --> E{"Human gate 1:<br/>approve spec + plan?"}
  E -- changes --> C
  E -- approved --> F["Implementers, test-first<br/>(parallel when files are disjoint)"]
  F --> G["Verifier on the real local stack<br/>→ verification.md"]
  G -- fails --> F
  G -- passes --> H["Reviewer<br/>→ review.md"]
  H -- must-fix --> F
  H -- clean --> I{"Human gate 2:<br/>merge?"}
  I -- merged --> J["Update TASKS.md, QUESTIONS.md, ADRs"]
```

Status lives in the header of `docs/specs/NNN-name/spec.md`:
`draft → in-review → approved → implementing → verifying → reviewing → done` (or `blocked`).

## Gates and their evidence

| Gate | Pass condition | Evidence file |
| --- | --- | --- |
| Spec approved | Human sets status `approved`; every requirement maps to an acceptance check; every invariant touched is named | `spec.md`, `plan.md` |
| Implementation done | All tasks ticked; `pnpm test`, `pnpm typecheck` and `pnpm lint` pass | `tasks.md` |
| Verified | Each acceptance check is run against the real stack, with commands and output pasted | `verification.md` |
| Reviewed | No open must-fix items; each finding has an outcome | `review.md` |
| Merged | Human merges the branch into `main` | git history |

## Criticality

Each task in TASKS.md is tagged `critical` or `standard`.

- **Critical:** knowledge and rules, the assessment engine, masking and the agent boundary. These get the strongest models available, a consultant from a different model family, and verification and review by two independent agents where practical.
- **Standard:** faster models, with one verifier and one reviewer.

## Rules for every agent

Agents follow [AGENTS.md](../AGENTS.md).
- Agents may commit only on their feature branch.
- Only the human merges to `main`.
- Commit messages describe the change; they carry no tool, assistant or personal names.
