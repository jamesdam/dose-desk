# 0011. Agent loop: framework or plain tool calling

- **Status:** Proposed (decided in T6)
- **Date:** 2026-12-17
- **Invariants touched:** 7, 10, 11, 12

## Context

The agent has a fixed set of eight tools, a hard step budget, mandatory code checks, masking, run logging and replay. It doesn't need memory, multi-agent handoff or long-running workflows.

## Options

1. **An agent framework (Mastra).** Tool definitions, tracing and a workflow model come built in. The risk is extra concepts to explain, and the budget, masking and replay must still be enforced by our own code.
2. **Plain tool calling with a provider-agnostic SDK (Vercel AI SDK).** A loop of about 100 lines that we own. The step budget, masking and replay sit visibly in one place, and the model provider is configurable.

## Decision

To be made in T6. Mastra is tried for at most one hour; if the agent and tools aren't working by then, use option 2. The criterion is whether each invariant check can be pointed to in under a minute during the demo.

## Consequences

Either way, invariants 7, 10, 11 and 12 are enforced by code we own and covered by tests, not by framework configuration.
