# 009. Operations view, where approving a mapping reruns cases

- **Issue:** #10 · **Critical:** no · **Invariants:** 2, 6, 8, 9, 11, 12 (and 1, 7 kept) · **ADRs:** 0008, 0010, 0011
- **Approved:**

## Where things stand

- **The data.** S5a's 300 cases in `data/generated/` cover 20 clinics, each listed with its clinic and visit in `index.json`. Spec 008's `qualityOf` reports each case's problems with no model.
- **No recordings.** Generated cases have none, so `runCase` stops at a replay miss (spec 007).
- **Code-read pointers.** The tests already assess every generated case without the model. `test/generated.ts` points code at each booklet line that may record a dose, then runs `verify` and `decide`.
- **Measured at `f47f433`.** That path assesses all 300 cases twice, with and without an `alias:MMR-II` approval, in 0.8 s.

  | | Settled | Needs review | Escalated (`entry_unreadable`) |
  | --- | --- | --- | --- |
  | No approvals | 111 | 129 | 60 |
  | `alias:MMR-II` approved | 141 | 99 | 60 |

  Exactly 30 cases change, each from needs review to settled.
- **Approvals today.** `approvalsFrom` validates records at the boundary (ADR 0011). The case screen's API accepts none.

## Decisions for the human

1. **How generated cases are assessed with no recordings.**
   - (a) **Code-read pointers, no model.** The path `test/generated.ts` uses moves into `src/run.ts` as `assessByCode`. The payload says `reader: 'code'`, and the screen says "Read by code, no model. Generated cases have no recordings: every booklet line that may record a dose is taken as an entry."
   - (b) **Record once** in `record` mode: 300 recordings.
     - It needs a key and money.
     - Every committed recording needs a leak review.
     - Any prompt change means recording all 300 again (ADR 0008).
   - **Recommend (a).** Code decides the verdict either way (invariant 1). The view is about counts and the rerun, which make no model call, and (a) says plainly what it is. A model's pointers on these cases belong to S5d's variants 2 and 3, which are out of scope here.
2. **Precomputed or computed on request.** The issue's note says "precomputed over S5a data".
   - (a) **On request.** `POST /api/ops` assesses the 300 cases under the approvals sent, and again with none for the "before" column. That takes about 0.8 s, as measured above.
   - (b) **A committed snapshot** (`data/ops.json`) written by a script, with a test that it equals a fresh run. Only the approval rerun is live.
   - **Recommend (a).** What is "precomputed" is the evidence: S5a's committed cases. Numbers computed on request can't go stale against the engine, there is no second copy to test, and the rerun is live either way.
3. **Where the approval record lives.**
   - (a) **Screen state.** `POST /api/approvals` takes `{ item, role, basis }`, stamps the date from the server's clock and `simulated: true`, validates the record with `approvalsFrom`, and returns it. The browser keeps the returned records and sends them whole with each `POST /api/ops`, as the case screen does with answers. Each run's log records them. A reload starts with no approvals again.
   - (b) **A gitignored file** (`runs/approvals.json`) appended by the API. It survives a restart, but adds file writes, concurrency and a reset step for the demo.
   - (c) **Change the knowledge file** (`status: 'approved'` in `products.ts`). Ruled out: ADR 0011 says an approval is an input and creates no new version.
   - **Recommend (a).** No knowledge file and nothing committed changes. The same records give the same payload (invariant 9). The reset is a reload, which suits a simulated approval.

## Outcome and checks

Marcus opens the operations view at `/?view=ops` and sees, for November 2026 across 20 clinics:
- case counts by clinic and status;
- estimated nurse time, with each assumption labelled;
- why cases are held.

Dr Nair approves `alias:MMR-II` there, and the 30 affected cases rerun with no model call. Their statuses are shown before and after.

| # | PR | Acceptance check |
| --- | --- | --- |
| 1 | A | **One code path, labelled.** `assessByCode(caseDir, inputs, runs)` reads, masks, points at every line that may record a dose, then verifies and decides. It never builds a model client. Each run is logged (invariant 11), and its `run_started` event carries `reader: 'code'`. `test/generated.ts` calls `assessByCode`, and its 300 S5a results stay byte-identical. |
| 2 | A | **The ops payload is built on the server.** `opsPayload(approvals)` returns:<br>• `reader: 'code'`, and the period: the first and last visit in `index.json`;<br>• `byClinic`: per clinic and per case status (`settled`, `needs_review`, `escalated`), the `count` and its `cases`;<br>• `categories`: one entry per `Quality` field, with its label, `count` and `cases`, plus `held` (those cases whose status is not `settled`) and that list's count;<br>• `awaiting`: each proposed item named by an `awaitingApproval`, with the held cases that name it;<br>• `time`: each assumption as `{ status, minutes, source: 'assumption' }`, and `total` with the terms it adds;<br>• `changes`: each case whose status differs from the no-approvals run, `{ case, clinic, before, after }`.<br>A case is `settled` when no verdict and no plan is `needs_review`, and `escalated` when it isn't assessed. |
| 3 | A | **Every number traces to rows.** Tests over the 300 cases:<br>• each `count` equals its list's length;<br>• the `byClinic` lists partition the case ids in `index.json`;<br>• each category's `cases` are exactly the cases whose `qualityOf` field is non-empty;<br>• `total` is the sum of each status's count times its minutes. |
| 4 | A | **The approval boundary.** `POST /api/approvals` with `{ item: alias:MMR-II v1, role: 'medical lead', basis }` returns a record with the server's date and `simulated: true`. A blank basis, another role, an unknown, approved or stale item, or extra fields get 400 with a fixed body. `POST /api/ops` takes `{ approvals: [...] }` and checks every record with `approvalsFrom`. Content type and body size are checked as on the case API (spec 006, check 2). |
| 5 | A | **The rerun** (ADR 0011 tests):<br>• the approval changes exactly the 30 `MMR-II` cases, each from `needs_review` to `settled`;<br>• every other case's assessment is byte-identical;<br>• the same records in any order give a byte-identical payload;<br>• no request reads a recording or builds a model client.<br>The existing invariant 8 guards cover the new files: nothing reads `data/expected/`. |
| 6 | B | **Invariant 2 on the view.** The view renders only the payload: no date arithmetic, status or rule logic, and no counting (`length`, `reduce`, `filter` on payload lists). Every number, date and status word on screen is found at a named payload path. Changing any one count in the payload changes the screen. |
| 7 | B | **What the view shows.**<br>• a header with the period, "20 clinics" and the reader label of decision 1;<br>• a clinic × status table;<br>• categories, ranked by held count;<br>• the awaiting item, with the count of held cases;<br>• time, with each assumption tagged "Assumption, illustrative" and the sum written out.<br>Each count is a `details` whose `summary` is the number and whose body lists the case ids (with line ids for categories). |
| 8 | B | **Approve.** A `form` holds:<br>• the item `alias:MMR-II v1`, with its status "Proposed, not yet approved";<br>• a `select` for the approver role (empty first, then "medical lead");<br>• a `textarea` for the basis.<br>"Approve" stays `disabled`, with "Give a basis and the approver role to approve." linked by `aria-describedby`, until both are filled. On submit it creates the record, then reruns with it. The record then shows role, date, basis and "Simulated approval". A table lists the changed cases' clinic and status before and after, from `changes`. Everything is reachable and usable by keyboard; native elements only. |
| 9 | B | **Screenshots** from a real browser, in the PR: the view before approval, the form with the button disabled and its message, and the view after approval with the before/after table. |

## Plan

- **Approach:**
  - `src/run.ts` gains `assessByCode`, sharing `sourcesOf` and `runLog` with `runCase`. `dosePointers` moves next to `mayRecordDose`.
  - `src/server/ops.ts` builds `opsPayload` from `index.json`, `assessByCode` and `qualityOf`, and holds the handlers for `POST /api/ops` and `POST /api/approvals`. `vite.config.ts` mounts them, reading `data/generated`.
  - `web/ops.tsx` renders the payload. `web/main.tsx` routes `?view=ops` and adds the link.
- **Time assumptions** (QUESTIONS.md), each shown as "Assumption, illustrative":
  - settled, 5 minutes;
  - needs review, 20 minutes, including the senior nurse's time;
  - escalated, 30 minutes.

  Week 1 discovery (brief.md) times real cases to replace them.
- **Reuse:** `verify`, `decide`, `qualityOf`, `approvalsFrom`, `runLog`, the case API's boundary helpers (`bodyOf`, content type), `web/format.ts` for dates and status words; native `form`, `select`, `textarea`, `details` and `button`. Nothing hand-written beyond the payload builder, two handlers and one component.
- **New dependencies:** none.
- **Feeds S5d (#11) without building it.** `assessByCode` is the code-reader path the harness may import from `evals/` as a labelled variant. The ops payload holds no ground truth, and scoring stays in `evals/`.
- **Out of scope:**
  - a case screen for generated cases;
  - approving rules or other items from the view;
  - persistence of approvals across reloads;
  - recordings for generated cases;
  - charts (counts are tables);
  - access control: the role is a recorded field (ADR 0011).

## PR split

- **PR A, server.** Checks 1 to 5: `assessByCode`, `opsPayload`, both handlers and their tests. About 350 lines.
- **PR B, view.** Checks 6 to 9: `web/ops.tsx`, routing, CSS, component tests and screenshots. About 350 lines. It closes #10.

## Tasks

Test-first; tasks in the same group touch disjoint files.

| # | PR | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- | --- |
| 1 | A | `assessByCode` in `src/run.ts`, logged with `reader: 'code'`; `test/generated.ts` uses it; the 300 results unchanged (check 1) | A1 | | [ ] |
| 2 | A | `opsPayload` counts by clinic and status, categories, awaiting items and time, each with its rows (checks 2, 3) | A2 | | [ ] |
| 3 | A | `POST /api/approvals` and `POST /api/ops`, with the boundary errors (check 4) | A3 | | [ ] |
| 4 | A | Before/after `changes`, and the ADR 0011 rerun tests (check 5) | A2 | | [ ] |
| 5 | B | The view renders the payload; invariant 2 test (checks 6, 7) | B1 | | [ ] |
| 6 | B | The approve form: disabled with its message, create then rerun, before/after table (check 8) | B1 | | [ ] |
| 7 | B | Screenshots from a real browser (check 9) | B2 | | [ ] |

## Spec review

## Verification

## Code review
