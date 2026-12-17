# 0009. Replay-first model calls; a missing recording is an error

- **Status:** Accepted
- **Date:** 2026-12-17
- **Invariants touched:** 9, 11, 12

## Context

The demo must run anywhere without an API key, and must look the same every time. Tests must not make network calls. We also need to test what happens when the model misbehaves.

## Decision

All model calls go through one client interface with three modes:
- **`replay`** (the default): looks up a recorded response by a hash of the canonical request (model, system prompt, tools, messages). A miss is an error, never a silent live call.
- **`record`**: makes the live call and saves the response.
- **`live`**: makes the call without saving.

Recordings are small JSON files committed with the demo cases. Mutation tests edit recorded responses (wrong dates, invented spans, claimed verdicts) to prove the code checks reject them. Viewer interactions (answers, approvals, toggling a source) run after the model step, so replay still covers them.

## Alternatives considered

- **HTTP-level interception libraries.** They depend on which HTTP client the model SDK uses. An application-level interface is client-agnostic and simpler to explain.
- **Live calls in the demo.** Network, cost and non-determinism during a walkthrough.

## Consequences

- Any prompt change invalidates the recordings, which must then be re-recorded. That's intentional: a stale recording can't hide a prompt change.
- The run log records whether each call was replayed or live.
