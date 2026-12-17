# NNN. Feature name

- **Issue:** #N · **Critical:** yes/no · **Invariants:** … · **ADRs:** …
- **Approved:** (human, date). Nothing is built until this line is filled in.

<!-- About one page. If it grows past that, split the issue. -->

## Decisions for the human

The 1–3 choices you're asking the human to make. For each: the options, your recommendation and why, in one line each.

## Outcome and checks

What the user can do afterwards, in one sentence. Then:

| # | Acceptance check (command or observable behaviour) |
| --- | --- |
| 1 | … |

## Plan

- **Approach:** the simplest design that passes the checks, in 3–5 lines.
- **Reuse:** the standard library or framework features or packages used. Anything hand-written says why.
- **New dependencies:** none, or each one with a reason (they need approval).
- **Out of scope:** …

## Tasks

Test-first; tasks in the same group touch disjoint files.

| # | Task | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- |
| 1 | … | A | | [ ] |

## Spec review

The reviewer's points and how each was resolved, in one line each.

## Verification

The commands run, their output and pass/fail, one row per check.

## Code review

Important findings only, with their outcome. Then the verdict.
