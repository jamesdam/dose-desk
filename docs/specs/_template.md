# NNN. Feature name

- **Task:** TN · **Critical:** yes/no · **Invariants:** … · **ADRs:** …
- **Approved:** (human, date). Nothing is built until this line is filled in.

## Why

One paragraph: the problem, and the demo scene or evaluation it serves.

## Requirements and acceptance checks

| Req | Requirement | Check (command or observable behaviour) |
| --- | --- | --- |
| 1 | … | `pnpm test -- …` |

## Plan

- **Approach:** the simplest design that passes the checks.
- **Reuse:** the standard library or framework features or packages used. Anything hand-written says why.
- **Files:** …
- **New dependencies** (need approval): …
- **Out of scope:** …

## Tasks

Test-first. Tasks in the same group touch disjoint files.

| # | Task | Files | Group | Red: failing assertion seen | Done |
| --- | --- | --- | --- | --- | --- |
| 1 | … | … | A | `expected … to be …` | [ ] |

## Verification

The commands run and their output, one row per check, with pass/fail.

## Review

Important findings only, with their outcome. Then the verdict.
