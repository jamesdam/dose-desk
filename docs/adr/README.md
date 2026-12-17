# Architecture decision records

One file per decision, numbered, never rewritten once accepted. To change a decision, add a new ADR that supersedes the old one, and set the old one's status to `Superseded by NNNN`.

Template: [0000-template.md](0000-template.md). Statuses: `Proposed`, `Accepted`, `Superseded`, `Rejected`.

| # | Decision | Status |
| --- | --- | --- |
| [0001](0001-record-architecture-decisions.md) | Record architecture decisions | Accepted |
| [0002](0002-model-points-code-decides.md) | The model points at evidence; code reads it and decides | Accepted |
| [0003](0003-enumerate-readings-never-guess.md) | Enumerate every reading of uncertain facts; escalate when verdicts differ | Accepted |
| [0004](0004-own-engine-cdsi-vocabulary.md) | A small in-house rules engine using CDSi vocabulary, not an adopted forecaster | Accepted |
| [0005](0005-curated-product-table-standard-codes.md) | A curated product table keyed to standard codes | Accepted |
| [0006](0006-per-antigen-evaluation.md) | Evaluate per antigen, display per vaccine | Proposed |
| [0007](0007-proposed-knowledge-only-flags.md) | Proposed rules and mappings can only escalate | Accepted |
| [0008](0008-mask-before-model.md) | Mask identity before every model call, in three blocking steps | Accepted |
| [0009](0009-replay-first-model-calls.md) | Replay-first model calls; a missing recording is an error | Accepted |
| [0010](0010-boring-typescript-stack.md) | One-language, boring TypeScript stack | Accepted |
| [0011](0011-agent-loop-framework.md) | Agent loop: framework or plain tool calling | Proposed |
