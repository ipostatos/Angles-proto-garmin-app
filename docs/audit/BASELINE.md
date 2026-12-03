# Baseline (measured 2026-12-03)

Machine: Windows 11, Node 25.6.0, npm 11.1.0 (CI uses Node 20 on Ubuntu).
Commit `41b85d3`, existing `node_modules`.

| Check | Baseline (41b85d3) | This branch (`283d91d`) |
|---|---|---|
| `npm run lint` | pass (0 warnings) | pass |
| `npm run typecheck` | n/a (no TypeScript) | pass, strict, `src/core` |
| `npm test` | 25 files, **246** tests, all pass | 29 files, **296** tests, all pass |
| `vite build` | pass, 217 ms, `index-pIwBsXGi.js` 364.08 kB / 104.55 kB gzip | pass, 363.60 kB / 104.50 kB gzip |
| `npm audit` | **12** (6 moderate, 5 high, **1 critical**) → CI gate would fail | **0** |
| Last CI run on main | success, 2026-10-21 (before the new advisories) | not pushed |

The baseline bundle hash `index-pIwBsXGi.js` equals the one recorded for the
v2.0.1 production deploy, so the build here matches production.

## Coverage at baseline (`vitest --coverage`, statements / branches)

| Module | Stmts | Branch | Note |
|---|---|---|---|
| `src/domain/angles.js` | 50% | 25% | sortAngles untested |
| `src/domain/holds.js` | 7% | 33% | only a test imports it (dead) |
| `src/domain/merge.js` | 98% | 80% | |
| `src/domain/migration.js` | 95% | 81% | |
| `src/domain/diff.js` | 100% | 82% | |
| `api/_lib/*Store.js` | 4–8% | 0% | SQL adapters, covered through mocks one level up |
| Work-mode order and front | **0** (inline in components) | | now covered: `src/core/core.test.ts` (fixtures + 2000 random jobs), `WorkModeOverlay.test.jsx` |

## Not measured (and why)

- Initial load time, memory, re-renders: no reproducible environment set up in
  this pass; nothing reported slow. Measure before any performance work.
- Production catalog statistics (how many angles, value ranges per set-up):
  the local env has no database URL and pulling production secrets was not
  needed for this pass. Useful for R3; ask before reading production data.
