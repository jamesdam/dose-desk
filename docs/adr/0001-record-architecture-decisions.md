# 0001. Record architecture decisions

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

Dose Desk sits next to a clinical workflow. The Head of Clinical Informatics will ask *why* the system is built the way it is: why the model can't decide a verdict, why rules aren't learned, and where each conclusion comes from. Those answers must outlive the people who made the decisions.

## Decision

We keep lightweight ADRs in `docs/adr/`, one per significant decision, using [the template](0000-template.md). An accepted ADR is never edited except to change its status; a new ADR supersedes it. Every ADR names the invariants (docs/SPEC.md) it touches.

## Alternatives considered

- **Decisions only in SPEC.md.** SPEC describes the current state, not why we chose it or what we rejected.
- **Decisions in commit messages or pull requests.** Hard to find later, and they scatter the reasoning.

## Consequences

Each feature spec that makes an architectural choice adds or cites an ADR. Reviewers check that code follows the accepted ADRs.
