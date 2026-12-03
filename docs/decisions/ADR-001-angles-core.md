# ADR-001: Angles Core, a runtime-free module for production rules

Status: accepted on branch `refactor/production-architecture` (not merged).

## Context

The rules that decide what the operator cuts next (order of angles, next /
skipped) lived inline in React components, copied four times on the website
and once more in the watch app. None of the website copies had tests.

## Problem

A change to one copy would silently disagree with the others, and the rules
could not be reused (watch tooling, a future package, other workshop tools).

## Considered alternatives

1. Leave inline, add component tests only. Keeps the duplication.
2. Move into `src/domain/` as JavaScript. Removes duplication, but no
   guarantee the module stays free of browser APIs.
3. **New `src/core/` in strict TypeScript with no DOM lib and no Node
   types.** The compiler rejects any use of `window`, `localStorage`,
   `fetch` or Node APIs (verified by a probe file).

## Decision

Option 3. `src/core/index.ts` is the only import point. `domain/angles.js`
re-exports from it for existing imports.

## Rationale

Same behaviour proved by golden tests against frozen copies of the old code.
The boundary is enforced by the compiler, not by convention. The module can
later become its own package without changes.

## Consequences and trade-offs

- `typescript` becomes a dev dependency; CI runs `npm run typecheck`.
- The core holds only rules that exist today. No formulas were added: the app
  does not compute geometry (see `docs/production/MATHEMATICAL_MODEL.md`).
  Extracting a "package" is premature until a second consumer exists.
- The watch keeps its own Monkey C copy (Connect IQ cannot import TS); the
  port in `tests/golden/watch-order.test.js` must be kept in step by hand.
