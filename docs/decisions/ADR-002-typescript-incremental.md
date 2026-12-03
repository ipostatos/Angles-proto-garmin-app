# ADR-002: TypeScript from the core outward

Status: accepted on branch `refactor/production-architecture` (not merged).

## Context

The app is JavaScript (React + Vite). Vite and Vitest compile `.ts` without
extra setup, so mixing is possible file by file.

## Problem

Converting everything at once (≈ 6000 lines of JSX, two monolith components)
would be one huge, hard-to-review change in a production tool.

## Considered alternatives

1. Big-bang conversion. Rejected: risk, review size.
2. `checkJs` over the whole JS codebase. Many errors at once, no clear end.
3. **Strict TS for new and extracted modules, growing outward**: core →
   data models / validation → storage clients → hooks → components.

## Decision

Option 3 with the strict flags from the refactoring brief (`strict`,
`noUncheckedIndexedAccess`, `exactOptionalPropertyTypes`,
`noFallthroughCasesInSwitch`). `tsconfig.json` includes only `src/core`
today; each later step widens `include` and must pass with zero errors, no
`any`, no `@ts-ignore`.

## Consequences

- Two languages for a while; ESLint covers JS only until typescript-eslint
  is added (when TS reaches components).
- TypeScript 7 (native compiler) is used. The lockfile carries its
  per-platform binaries, including linux-x64 for CI; verified locally on
  Windows, first CI run pending.
