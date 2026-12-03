# Technical debt (audit, 2026-12-03)

Each item has evidence and a verdict. "Keep" means it was looked at and is
fine as it is.

## Real debt

| # | Item | Evidence | Verdict |
|---|---|---|---|
| D1 | `App.jsx` is a monolith: load, selection, tables, viewer, work mode, print, login, watch dialog in one component. | 1584 lines, 77 hook calls. | Split by responsibility in small PRs (plan step 4). |
| D2 | `AdminPage.jsx` is a monolith. | 1227 lines, 63 hook calls; `features/admin/index.js` only re-exports parts. | Split after D1. |
| D3 | Production rules duplicated three times on the web. | Sort in `App.jsx` ×2, `WorkModeOverlay.jsx` ×2, `domain/angles.js` sortAngles; work front ×2. | **Fixed on this branch**: `src/core`. |
| D4 | Helpers duplicated between modules. | `normalizeHoldName`, `sanitizeHoldList`, `sortHolds` in both `domain/holds.js` and `domain/migration.js`; `isSafeRasterDataUrl` in `validation.js` and `migration.js`; `clamp` in `migration.js` and core. | `domain/holds.js` is only imported by a test: delete or make migration import it. Small PR. |
| D5 | Same `MAX_DB_SIZE_KB` / `serializedSizeKB` in `storage/db.js` and `storage/importExport.js`. | Both files. | Keep one. Small PR. |
| D6 | Empty `catch {}` blocks hide storage errors. | 8 places: `storage/workProgress.js` ×2, `storage/db.js` ×2, `storage/changeNotifications.js`, `App.jsx:1362`, `AdminPage.jsx` ×2. | Fine for theme/last-seen; **not** fine for work progress (R6). |
| D7 | ESLint does not cover TypeScript. | `eslint.config.js` `files: ['**/*.{js,jsx}']`. | Acceptable while TS is only `src/core` (tsc strict covers it). Add typescript-eslint when TS reaches components. |
| D8 | Docs drift. | `docs/ARCHITECTURE.md` lists empty `contexts/`, `constants/`, `assets/` folders that do not exist; says `domain/` holds "angle computation". | Update with this branch's docs PR. |
| D9 | Work-mode colours hard-coded in the component, separate from `styles/theme.js`. | `WorkModeOverlay.jsx` object `t`. | Move to tokens when the design-token step happens. |

## Looked at and kept

| Item | Why it stays |
|---|---|
| `localStorage` for device-only state | Tiny data (progress, theme, station id). IndexedDB would add a dependency and a migration for no gain. |
| No service worker / offline website | The catalog is access-controlled and shared; caching it on phones conflicts with "code change locks devices out". The watch is the offline tool. Changing this is a product decision, not debt. |
| No Zustand/Redux | State is local to two components; splitting them (D1, D2) fixes the real problem. |
| No Zod | Runtime validation already exists and is tested (`migration.js`, `api/_lib/*`). Revisit only if validation code grows. |
| Inline styles + `theme.js` | Works, no runtime cost worth measuring; a UI library would be heavier than the app. |
| `api/_lib`, `domain/merge.js`, `domain/diff.js`, `domain/migration.js` | Pure, tested, reviewed twice for security. |
| Bundle 364 kB (105 kB gzip), one chunk | Single-page tool on a phone in the workshop; lazy-loading the admin page is an option, not a need. No measured slowness. |
