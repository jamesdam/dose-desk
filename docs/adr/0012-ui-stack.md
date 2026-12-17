# 0012. Vite, React, Tailwind and shadcn/ui for the UI

- **Status:** Proposed
- **Date:** 2026-12-17
- **Invariants touched:** 2

## Context

The UI is a split case screen and an operations view, built in about three hours (S4) and kept small. It must show every fact with a source, be keyboard-first and accessible, and run offline in replay mode. The architecture already places it in `web/` as Vite + React.

## Decision

Use Vite, React and TypeScript, styled with Tailwind CSS, and build components from shadcn/ui (Radix primitives copied into the repo). Design tokens are in [DESIGN.md](../DESIGN.md). Radix provides focus handling, radio groups, dialogs and keyboard behaviour, so accessibility is not hand-written.

## Alternatives considered

- **Plain CSS and hand-written components.** No dependency, but we would rebuild focus, radio and dialog behaviour.
- **A packaged component library (MUI, Mantine).** Fast, but heavy and harder to restyle to the DESIGN.md status tokens.
- **Server-rendered pages with htmx.** Simple, but live answers and span highlighting are easier in React, and the stack is already decided.

## Consequences

Components are copied into the repo, so we own and review them; only the ones used are added. New packages (Tailwind, Radix, the shadcn/ui CLI, a font package) still need approval in the S4 plan and `QUESTIONS.md`. Contrast of the status tokens is checked in S4.
