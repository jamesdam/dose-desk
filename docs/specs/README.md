# Feature specs

One folder per feature: `NNN-short-name/`, numbered in the order work starts. Process: [WORKFLOW.md](../WORKFLOW.md).

| File | Written by | Purpose |
| --- | --- | --- |
| `spec.md` | Spec author | What and why: requirements, acceptance checks, invariants touched, out of scope, status |
| `plan.md` | Spec author | How: design, files to touch, ADRs followed or proposed, risks, consultant's notes |
| `tasks.md` | Spec author | Ordered, test-first tasks, each marking which files it touches (so parallel tasks don't collide) |
| `verification.md` | Verifier | Each acceptance check, the exact command run, its output, and pass/fail |
| `review.md` | Reviewer | Findings ranked by severity (must-fix, should-fix, nit), with an outcome for each |

Templates are in [_templates/](_templates/). SPEC.md and the accepted ADRs play the role of a constitution: a feature spec may not contradict them. To change one, propose a new ADR in the plan.

| # | Feature | Task | Criticality | Status |
| --- | --- | --- | --- | --- |
| — | none yet | | | |
