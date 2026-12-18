# 0009. One bounded tool-calling loop, no agent framework

- **Status:** Accepted
- **Date:** 2026-12-17
- **Invariants touched:** 7, 10, 11, 12

## Context

The agent needs a fixed set of nine tools, the ninth being `answer`, which carries the final JSON (spec 012), a hard step budget of eight calls in all, masking on every outbound message, a run log and replay. It doesn't need memory, multi-agent handoff or long-running workflows.

## Decision

Write one loop of about 100 lines on a provider-agnostic SDK (Vercel AI SDK tool calling). The step budget, masking, logging and replay all sit in that loop, where they can be pointed to in under a minute.

## Alternatives considered

- **An agent framework (Mastra).** Built-in tools, tracing and workflows we don't need. The invariants would still have to be enforced by our own code, behind extra concepts.

## Consequences

We own a little more code. Every invariant check lives in one readable place and is tested directly.
