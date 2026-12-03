# Feature inventory (audit, 2026-12-03, commit 41b85d3)

Criticality: **C** = a wrong result reaches the saw or loses work;
**H** = blocks the workshop; **M** = inconvenient; **L** = cosmetic.
Tests: what covered it at baseline (before this branch).

| # | Feature | User scenario | Code | In → Out | Crit. | Tests at baseline | Refactoring risk |
|---|---|---|---|---|---|---|---|
| F1 | Catalog load | Open the site, see holds | `storage/db.js` loadState, `api/state.js`, `api/_lib/stateService.js` | revision + catalog JSON → sanitized v2 data | H | api state tests, db.test | Low: pure + tested |
| F2 | Access gate (workshop code) | Operator enters the code once per device | `features/access/AccessGate.jsx`, `api/_lib/access.js` | code → 400-day cookie | H | access.test, App.test | Low |
| F3 | First run + onboarding | Fresh DB: create admin and code | `features/access/*`, `api/account/[action].js` | setup token → admin | M | account.test | Low |
| F4 | Hold list, search, saw filter | Find and pick the holds of a job | `App.jsx` visibleHolds | catalog, query → holds | M | App.test (partly) | Medium: inside App.jsx |
| F5 | **Merged cut list per set-up** | See one MAIN and one STEFAN list, sorted | `App.jsx` selectedAngles → now `core/cutting.ts` | selected holds → ordered rows | **C** | **none** for order | Was high; now frozen by golden tests |
| F6 | Sort direction per table | Flip ↑/↓ | `App.jsx` mainSort/stefanSort (defaults desc/asc) | — | C | none | Defaults are a production rule (see R1) |
| F7 | Drawing viewer | Tap a row, see its drawing or hold cover | `App.jsx` viewerSrc, `features/operator/DrawingViewerCard.jsx` | active row → image | M | App.test | Low |
| F8 | **Work mode** | Tick off angles on the phone; next = green, skipped = red | `components/WorkModeOverlay.jsx` + `core/cutting.ts` | rows, checked ids → statuses | **C** | **none** | Now covered (core + component test) |
| F9 | Work progress save/restore | Leave and come back to the same job | `storage/workProgress.js`, `App.jsx` resumeProgress | holds, checked ids → localStorage | C | workProgress.test | Silent failure if storage is blocked (R6) |
| F10 | Print sheets | A4 for ALL / MAIN / STEFAN | `components/PrintSheet.jsx`, `PrintModeSelect.jsx` | rows → print layout | M | none | Low |
| F11 | Send to watch | Pick a station, send the job | `features/operator/SendToWatchDialog.jsx`, `api/watch.js` POST | hold names → watch_selection | H | watch.test | Low |
| F12 | Watch app | Cut list on the wrist, vibration on a skip | `garmin/source/*` | `/api/watch` → list, done keys | **C** | none in CI (Monkey C) | Differs from web (R1, R2) |
| F13 | Watch pairing + stations | Pair a watch with a 6-digit code | `api/_lib/stationStore.js`, `features/admin/AdminStations.jsx`, `garmin/source/PairView.mc` | code → token | H | watch.test | Low |
| F14 | Admin catalog editing | Add holds, angles, drawings | `components/AdminPage.jsx` | edits → draft → PUT | **C** (wrong number = wrong cut) | App.test partly | High: 1227-line component; silent clamp (R5) |
| F15 | Save with 3-way merge on 409 | Two admins edit at once | `domain/merge.js`, `features/admin/MergeConflictDialog.jsx` | base, mine, theirs → merged | H | merge.test | Low |
| F16 | Change history | Who changed what | `api/history.js`, `domain/diff.js` | — | M | history + diff tests | Low |
| F17 | Import / export JSON | Backup, move data | `storage/importExport.js`, `domain/migration.js` | file → sanitized draft | H | migration.test, importExport.test | Low |
| F18 | Images in private storage | Covers and drawings | `api/images.js`, `features/admin/AdminImages.jsx` | file → blob ref | M | images.test | Low |
| F19 | Admin settings | Code, password | `features/admin/AdminSettings.jsx`, `api/account` | — | H | account.test | Low |
| F20 | Change notifications | "Catalog changed" banner | `storage/changeNotifications.js`, `App.jsx` | latest change id | L | none | Low |
| F21 | Error boundary | Crash screen instead of white page | `components/ErrorBoundary.jsx` | — | M | none | Low |
| F22 | Work-mode theme | Light/dark at the saw | `App.jsx`, `WorkModeOverlay.jsx` | — | L | none | Low |

## Not present (checked, so not assumed)

- Angle computation, compound angles, mirrored parts, coordinate systems,
  machine compensation: **absent** (see `CURRENT_STATE.md`).
- Offline mode for the website, service worker: **absent** (online-only by
  design; the watch is the offline tool).
- IndexedDB, Zustand/Redux, Zod, Playwright/E2E, visual regression: **absent**.
- Direct machine control: **absent** (and out of scope without a safety spec).
