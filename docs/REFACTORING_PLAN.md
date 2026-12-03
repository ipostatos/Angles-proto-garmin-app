# Refactoring plan

Variant **B, narrow** (reasons in `docs/audit/CURRENT_STATE.md`). Every step
is its own small PR from fresh `main`, keeps all gates green (audit,
typecheck, lint, tests, build) and changes no behaviour unless the step says
so and the owner agreed.

## Done on `refactor/production-architecture`

| Commit | Step |
|---|---|
| `eff4aaf` | Golden master: cut order, work front, labels; watch port pinning R1/R2 |
| `c6d8b3c` | Angles Core in strict TypeScript; App and work mode use it; work-mode UI test; typecheck in CI |
| `283d91d` | npm audit 12 → 0 (CI gate was going to fail), no major bumps |
| (docs) | Audit, risk register, mathematical model, ADR-001/002, this plan |

## Needs an owner decision first (blocks rule changes)

1. ~~R1 STEFAN order~~: high to low (answered 2026-12-03, done).
2. ~~R2 same angle twice~~: each ticked on its own (answered, watch 1.3).
3. ~~R3 STEFAN numbers~~: catalog = edge, show tilt 90 − edge (answered, done).
4. ~~R5 out-of-range input~~: rejected with a message when typed (done; import still clamps).

When answered: change the rule in `src/core` (and `Progress.mc` for the
watch), update fixtures in the same commit with the reason, release watch
firmware if needed.

## Next safe steps (no behaviour change)

| # | Step | Size |
|---|---|---|
| 1 | Remove dead `domain/holds.js` duplicates; one `serializedSizeKB` (D4, D5) | XS |
| 2 | Catalog data models in TS (`Hold`, `Angle`, `Catalog`), then `migration.js` → `.ts` behind its existing tests | S |
| 3 | `App.jsx`: extract hooks `useCatalog`, `useSelection`, `useWorkMode` (D1), one per PR | M |
| 4 | `AdminPage.jsx`: catalog editor, history, settings as features (D2) | M |
| 5 | Update `docs/ARCHITECTURE.md` (D8) | XS |

## Proposals with a visible change (need OK)

- Work-progress save failure shown to the operator (R6).
- Next / skipped readable without colour: text or icon, larger angle digits
  in work mode (R8).
- Fixed locale for the tie-break (R4).

## Not planned, and why

IndexedDB, Zustand, Zod, service worker / offline website, Web Workers,
visual regression: no current problem they solve (see
`docs/audit/TECHNICAL_DEBT.md`). E2E with Playwright is worth adding once a
test backend (or API mocks) exists, so E2E runs never touch real data (R9).

## Release

Merging to `main` deploys to production. Not done without the owner's
explicit go. Rollback: promote the previous Vercel deployment (see
`docs/OPERATIONS.md`).
