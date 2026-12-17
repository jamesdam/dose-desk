# Tasks

Built as vertical slices: each one runs end to end and is demoable, so if time runs out we cut from the bottom, not the middle.

- Each slice is one feature spec (`docs/specs/NNN-name.md`, see [WORKFLOW.md](docs/WORKFLOW.md)), test-first from the outside in.
- **Critical** slices get a second, independent review.
- `[overnight-ok]` slices can run unattended between the human gates; `[needs-human]` slices need the human before moving on.
- The original task numbers (T2–T10) are shown in brackets.

| Slice | Budget | Critical |
| --- | --- | --- |
| S1 Walking skeleton | 4 h | yes |
| S2 Answers and routine case | 4 h | yes |
| S3 Agent boundary | 3 h | yes |
| S4 Case UI | 3 h | no |
| **Cut line:** the demo of scenes 1 and 2 is complete here. | | |
| S5 Scale, operations view and evaluation | 5 h | no |
| S6 Recordings and README | 1 h | no |

- [x] **S0 Scaffold** (T1). TypeScript, Node 22, pnpm, vitest, eslint, prettier, CI. *Check:* `pnpm check` passes.

- [ ] **S1 Walking skeleton: `hard-01` end to end** (parts of T2, T4, T5, T6). `critical` `[needs-human]`
  - **First failing test:** `pnpm cli assess hard-01` reports MMR dose 2 as `needs_review`, caused by the date `03/04/2025`.
  - **Minimum to pass it:**
    - the `hard-01` fixture (booklet text, separate identity, expected result in `data/expected/`);
    - a booklet adapter;
    - date readings;
    - pointer verification (verbatim, whole entry);
    - worlds and the engine for R2 only;
    - a replay model client with one recorded response;
    - exact-value masking.
  - *Check:* invariants 3, 9 and 12 tested. Invariant 1 is tested by mutating the recorded response (dates, verdict, narrative) and getting a byte-identical assessment.

- [ ] **S2 Answers, knowledge and the routine case** (T2, T5). `critical` `[needs-human: every rule is reviewed]`
  - **Answers:** the nurse's answer or "I don't know" reruns code only. Code-only reruns also cover `routine-01`, mapping brands to say what counts and what's due.
  - **Knowledge as typed modules:** R1–R7, P1–P4, the demo products with aliases (each alias with its own status), a SNOMED CT "contains only" code where one exists, and two investigation policies (conflicting date, unknown product).
    - The types make it a compile error for an approved item to lack a basis, an approver role and a date, or for a proposed item to lack a "source silent" note.
    - One test covers unique ids, and that every quote appears in `docs/ncis-extract.md`.
  - **Engine to CDSi vocabulary:**
    - grace set per rule;
    - extra doses outside the credited count;
    - the R5 age scope and R1/R5/R6 planning;
    - `unsupported` for unmapped entries;
    - escalation when there are too many worlds;
    - proposed mappings keyed by mapping id;
    - the CDSi month-end convention;
    - the plan's earliest date rechecked in every world.
  - *Check:*
    - each rule has a boundary-pair test citing its source (for example, 27 vs 28 days);
    - invariants 3, 6 and 9 hold as properties (fast-check);
    - about ten hand-picked CDSi MMR/VAR cases pass, or are labelled as Singapore deviations.

- [ ] **S3 Agent boundary** (T6). `critical` `[needs-human]`
  - The full tool set, in one bounded loop (ADR 0011).
  - The model is configurable via `.env`; `.env.example` is provided.
  - Three-step masking on every outbound message.
  - Step budget of 8, then escalate.
  - A run log; record and live modes.
  - Parent recollections become leads; possible duplicates become proposals, never merges.
  - *Check:* invariants 4, 5, 7, 8, 10 and 11 tested. A missing recording fails loudly.

- [ ] **S4 Case UI** (T8, part). `standard` `[overnight-ok after S3]`
  - A split screen (evidence | investigation steps | assessment) for `routine-01` and `hard-01`.
  - The question can be answered live, including "I don't know".
  - Limits are visible in the UI. Minimal styling.
  - *Check:* invariant 2 tested. Every date and status on screen comes from the assessment object.

- [ ] **S5 Scale, operations view and evaluation** (T3, T4, T7, T8 part). `standard` `[overnight-ok]`
  - A seeded generator and corruption script ([SPEC.md](docs/SPEC.md#data)).
  - Duplicate and conflict detection, plus a data-quality report.
  - An operations view across 20 clinics, where approving one brand mapping reruns the affected cases (`ops-approve-01`).
  - An eval harness: three variants, and a metrics table in `evals/results.md` with failures listed.
  - *Check:*
    - the same seed gives byte-identical files;
    - every injected problem is in ground truth, with one test per problem type;
    - the table reports critical errors (n), abstention, questions asked, latency and cost per variant.
  - *If short of time:* about 50 cases, and only the baseline vs full-system variants.

- [ ] **S6 Recordings and README** (T9, T10). `standard` `[needs-human final pass]`
  - Recorded responses for the three demo scenarios: `pnpm demo` works with no API key.
  - The README has a two-minute tour, a one-command run (replay and live), the architecture sketch, and what is designed but not built.
  - *Check:* the README commands work from a clean checkout.
