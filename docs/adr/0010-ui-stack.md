# 0010. Vite and React for the UI, with plain CSS and native elements

- **Status:** Accepted (amended 2026-12-18, spec 006 decision 1b: Tailwind and shadcn/ui trimmed)
- **Date:** 2026-12-17
- **Invariants touched:** 2

## Context

The UI is a split case screen and an operations view, kept small. It must show every fact with a source, be keyboard-first and accessible, and run offline in replay mode. The architecture already places it in `web/` as Vite + React.

## Decision

Use Vite, React and TypeScript. Style with plain CSS, the [DESIGN.md](../DESIGN.md) tokens as custom properties. Build on native elements for accessibility: radios in a `fieldset`, `details`/`summary` for disclosure, `button`. Use a system font stack. The API is mounted on Vite's dev server, whose root is `web/`, on `127.0.0.1` (spec 006).

## Alternatives considered

- **Tailwind and shadcn/ui on Radix, with self-hosted fonts** (this ADR as first proposed). Radix handles focus and keyboard behaviour, but it adds about ten packages and copied components, which minimal styling doesn't need.
- **A packaged component library (MUI, Mantine).** Fast, but heavy and harder to restyle to the DESIGN.md status tokens.
- **Server-rendered pages with native form posts.** No runtime packages, but highlighting and the live rerun would be hand-written, and tests still need a DOM library.

## Consequences

The packages are `react`, `react-dom` and their types, `vite`, and for tests `happy-dom` and `@testing-library/react` with its peer `@testing-library/dom`, all pinned exactly (QUESTIONS.md). Native elements give arrow keys in a radio group, disclosure and focus. The real browser verifies them, since a DOM library doesn't emulate them. The contrast of the status tokens is checked in S4.
