# Current state (audit, 2026-12-03)

Audited commit: `41b85d3` (main, v2.0.1). Commit ids in `docs/audit`,
`docs/REFACTORING_PLAN.md` and the ADRs refer to the development repository;
this public copy carries the same changes in its own commits.
Work branch: `refactor/production-architecture`.

## What Angles actually is

A shared **catalog of climbing holds and the bevel angles of their panels**,
plus tools to cut a job at the saw: pick holds, get one merged list per
clamping set-up (MAIN, STEFAN), tick angles off on a phone (work mode) or on a
Garmin watch, print A4 sheets.

**The app does not compute angles.** Every angle is a number an admin typed
into the catalog. There is no geometry, trigonometry, compound-angle,
coordinate or unit conversion code anywhere in `src/`, `api/` or `garmin/`
(`git grep -E "Math\.(sin|cos|tan|asin|acos|atan2?|PI)|radian|toRad|deg2rad"`
over `src api garmin/source scripts` at 41b85d3: no hits). The "mathematics" of the app is:

| Rule | Where (before this branch) |
|---|---|
| Cut order: by angle, then by hold name | `App.jsx` selectedAngles (inline, twice), `WorkModeOverlay.jsx` (twice), `domain/angles.js` sortAngles (unused) |
| Work front: done / next / skipped | `WorkModeOverlay.jsx` (inline, twice) |
| Angle label: `45°`, `28.2°` | `domain/angles.js` toAngleLabel |
| Value sanitizing: number, clamped 0..90 | `domain/migration.js`, `AdminPage.jsx` AdminAngleRow |
| Watch list order and "missed" rule | `garmin/source/Progress.mc` (Monkey C) |
| Watch catalog payload order | `api/watch.js` toWatchCatalog |

This changes how the refactoring prompt applies: Phase 2 ("mathematical
engine") is about these production rules, not about formulas. No formula is
added (prompt rule: no new formulas without a confirmed production need).

## Stack (measured, not assumed)

| Area | Fact |
|---|---|
| Frontend | React 19.3, Vite 8.3, JavaScript (JSX). No TypeScript before this branch. |
| Routing | Hash routes via `hooks/useHashRoute.js` (`#/`, `#/admin`). |
| State | React `useState` only. `App.jsx` 77 hook calls, `AdminPage.jsx` 63. No global store. |
| Styling | Inline style objects from `styles/theme.js` (729 lines). No UI library. |
| Backend | Vercel Functions in `api/` (Node), Neon Postgres via `@neondatabase/serverless`. |
| Images | Private Vercel Blob, served by `/api/images` behind the access check. |
| Auth | Admin sessions (httpOnly cookie, scrypt), workshop code for operators, watch tokens. |
| Storage in the browser | `localStorage` for device-only state: work progress, theme, last station, last seen change. The catalog is **never** stored locally (online-only by design, `storage/db.js`). |
| PWA | `site.webmanifest` + icons only. **No service worker**, no offline cache. |
| Watch | Connect IQ app in Monkey C (`garmin/`), built with SDK 9.1 outside npm/CI. Works offline on its saved copy. |
| Tests | Vitest 4 + Testing Library + jsdom. 246 tests at baseline. No E2E. |
| Lint | ESLint 10 flat config, JS/JSX only. |
| CI | GitHub Actions: `npm ci` → `npm audit --audit-level=high` → lint → test → build; gitleaks on full history. |
| Deploy | Vercel, merge to `main` = production deploy. Environments and secrets: see OPERATIONS.md. |

## Architecture (as found)

```
src/
  App.jsx (1584 lines)        operator page: load, selection, tables, viewer,
                              work mode, print, login, send to watch
  components/AdminPage.jsx    admin surface (1227 lines)
  components/*                small presentational pieces
  features/{access,admin,operator}/   newer, cleanly split pieces
  domain/                     pure: migration, merge, diff, validation
  storage/                    fetch clients and localStorage helpers
api/                          serverless endpoints + _lib (well tested)
garmin/                       watch app
```

The backend (`api/_lib`) and `domain/` are in good shape: pure functions,
colocated tests, two independent security review rounds already done (see
`SECURITY_AUDIT.md`, `THREAT_MODEL.md`). The weak spots are the two monolith
components and rules duplicated between the website and the watch.

## Decision: variant B (incremental), narrow

- **Not D (rewrite):** the backend, access model and domain layer are sound
  and tested; a rewrite would only add risk.
- **Not C (deep subsystem migration):** there is no subsystem whose design is
  wrong. IndexedDB, Zustand, Zod, a service worker would each solve a problem
  the app does not have today (details in `TECHNICAL_DEBT.md`).
- **B, narrow:** pull the duplicated production rules into one tested core
  (done on this branch), introduce TypeScript from that core outward, split
  `App.jsx`/`AdminPage.jsx` by responsibility in small PRs, and get owner
  decisions on the rules where the website and the watch disagree.
