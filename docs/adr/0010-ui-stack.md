# 0010. Vite and React for the UI, with Tailwind, shadcn/ui and native elements

- **Status:** Accepted (amended 2026-12-18, spec 006 decision 1b: Tailwind and shadcn/ui trimmed; amended 2026-12-20 by spec 015: Tailwind and shadcn/ui adopted for styling)
- **Date:** 2026-12-17
- **Invariants touched:** 2

## Context

The UI is a split case screen and an operations view, kept small. It must show every fact with a source, be keyboard-first and accessible, and run offline in replay mode. The architecture already places it in `web/` as Vite + React.

## Decision

Use Vite, React and TypeScript. Style with Tailwind v4 through its Vite plugin, and shadcn/ui components copied into `web/components/ui/`, with the [DESIGN.md](../DESIGN.md) tokens as shadcn's theme variables (brand teal as primary) and the status tokens as `Badge` variants. Keep native elements where they carry keyboard behaviour: radios in a `fieldset`, `details`/`summary` for disclosure, the approver `select`, `button`. Inter and JetBrains Mono are bundled, so the screen fetches nothing. Spec 006 had trimmed Tailwind and shadcn/ui for plain CSS; spec 015 reverses that so the screens look finished. The API is mounted on Vite's dev server, whose root is `web/`, on `127.0.0.1` (spec 006).

## Alternatives considered

- **Plain CSS and a system font** (spec 006 to spec 014). No packages, but the screens looked unfinished, and every component was hand-styled.
- **A packaged component library (MUI, Mantine).** Fast, but heavy and harder to restyle to the DESIGN.md status tokens.
- **Server-rendered pages with native form posts.** No runtime packages, but highlighting and the live rerun would be hand-written, and tests still need a DOM library.

## Consequences

The packages are `react`, `react-dom` and their types, `vite`, and for tests `happy-dom` and `@testing-library/react` with its peer `@testing-library/dom`. Spec 015 adds `tailwindcss` and `@tailwindcss/vite`, `class-variance-authority`, `clsx`, `tailwind-merge`, `lucide-react`, `@fontsource-variable/inter`, `@fontsource-variable/jetbrains-mono`, and the Radix primitives `@radix-ui/react-slot`, `@radix-ui/react-label` and `@radix-ui/react-separator`. All are pinned exactly (QUESTIONS.md). Native elements give arrow keys in a radio group, disclosure and focus. The real browser verifies them, since a DOM library doesn't emulate them. The contrast of the status tokens is checked in S4.
