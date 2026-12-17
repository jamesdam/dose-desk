# 0010. One-language, boring TypeScript stack

- **Status:** Accepted
- **Date:** 2026-12-17

## Context

The MVP is small. It's demonstrated live, and every line must be explainable. The knowledge base, engine, agent tools and UI share the same types (rules, evidence, assessment).

## Decision

- **Language and runtime:** TypeScript 5.9 on Node 22, managed with pnpm.
- **Tooling:** vitest, eslint and prettier.
- **UI:** Vite + React.
- **Data:** JSON files on disk, no database.

TypeScript stays on 5.9 because typescript-eslint doesn't yet support 6.1 and later.

## Alternatives considered

- **Python backend + JS front end.** Two languages, and the types would be duplicated.
- **A full-stack framework.** More framework behaviour to explain than the app needs.
- **A database.** Not needed for about 300 synthetic cases. File-based data makes every number traceable to rows.

## Consequences

- Shared types end to end.
- Moving to production would add a database and an API service, which is designed, not built.
