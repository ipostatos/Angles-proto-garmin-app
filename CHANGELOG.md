# Changelog

All notable changes to this project are documented here. This project loosely
follows [Semantic Versioning](https://semver.org/).

## v2.2 — drawings

### Added
- **Interactive edge map.** Tap an angle in the cutting table and the hold's
  drawing highlights the edges to cut with it (CAD look, ISO 3098 lettering via
  osifont, edge numbers when one angle is cut on several edges, Focus steps
  through edge groups, Sheet / Map toggle, print and zoom in its header).
- **Draw a drawing in the admin.** "Draw drawing" opens an editor: draw the
  parts, put the hold's angles on edges; the site builds the framed sheet
  (cover picture) and the interactive map from it.
- **New hold flow.** After "+" the admin enters the hold's MAIN / STEFAN angles,
  then picks how to make its drawing: upload a picture, draw it, or start from a
  photo of a paper sketch.
- **Draft from a photo (optional).** SETTINGS → AI DRAFTS: the admin stores an
  Anthropic API key (encrypted on the server, only the last 4 characters are
  shown, password needed to change it, on/off switch). A photo of a paper
  sketch becomes a draft in the editor; the model is fixed to Claude Haiku 5.5.
- Pinch, drag and double-tap zoom in the image viewer; hold covers up to
  2000 px and under 1.5 MB.

### Changed
- A saw setting is never shown above 45°: anything above folds to 90 − angle
  on both saws, in tables, print and on the watch.
- Printing a drawing prints what the viewer shows; on iPhone and iPad it opens
  the share sheet with a PNG (then Print).
- On phones the fixed admin footer no longer hides the bottom of the tabs.

## v2.1 — pair a watch by QR

### Added
- **Pair by QR.** Angles 1.4 on the watch shows a QR code; the admin scans it
  with the phone camera, the site opens **ADD A WATCH** (sign-in first if
  needed), the admin picks a station or names a new one, presses ADD. The QR
  holds a one-time claim (128 bit, 15 min, stored hashed) after `#`, so it
  never reaches server logs. The page shows the watch's 6-digit code to compare
  before ADD (`?a=claiminfo`), so a link sent by someone else cannot quietly add
  their watch. `POST /api/watch?a=claim`.

### Changed
- The pairing window stays (OPEN PAIRING, 10 min), but the order no longer
  matters: Angles 1.4 waits on its screen and shows the QR as soon as the
  window opens.
- Hold search keeps its text after ticking a hold, so a family with one name
  (Parapetto 60 / 70 / 80) can be ticked in a row; the × in the field clears it.
- SETTINGS → Stations: short "Add a watch" steps with OPEN PAIRING; the 6-digit
  form is folded under "Pair with a code instead".

## v2.0.1

### Fixed
- Admin SETTINGS scrolls down to the stations and watches; the admin sidebar is
  wider so CATALOG / HISTORY / SETTINGS fit.
- The new workshop code is a plain text field, so the browser no longer fills
  the saved admin password into it (that made "set workshop code" fail with
  "password is not correct").

### Changed
- A device unlocked with the workshop code stays unlocked until the code
  changes (cookie up to 400 days, the browser maximum) instead of 30 days.

## v2.0 — access, stations, storage

### Added
- **Workshop access.** `GET /api/state` (and images, stations, watch catalog)
  needs an admin session or a workshop-code device. Operators enter the code
  once; the `angles_access` cookie lasts 30 days and is signed with a key
  derived from `SESSION_SECRET`, so it can never pass as an admin session.
  Setting a new code signs every operator device out.
- **First run.** With no admin in the database the app shows *Welcome to
  Angles*: create the admin and the workshop code (needs `SETUP_TOKEN` on
  Vercel). An admin with an empty catalog gets a short guide: holds, angles,
  drawings, SAVE.
- **ADMIN → SETTINGS:** workshop code, own password, images, stations and
  watches. Password and code changes are logged in HISTORY.
- **Stations.** One job per saw or operator; ⌚ asks which station. The old
  single watch selection becomes station *Saw 1*.
- **Watch pairing.** The server issues each watch a random token together with
  a 6-digit code (15 min) and stores only the token's SHA-256; an admin enters
  the code to pair the watch to a station, and can move or unpair it later.
  Codes are handed out only while an admin has pairing open (10 minutes);
  pairing requests, unknown tokens and wrong codes are throttled.
- **Sessions follow the password.** Admin sessions carry a fingerprint of the
  password hash: changing the password signs out every other device. Changing
  the workshop code asks for the admin's password.
- **Throttling by network:** IPv6 addresses are limited per /64, and all wrong
  workshop codes together are capped (100 per 15 minutes; over the cap only
  networks that already guessed wrong are stopped). Workshop codes are
  8+ characters; `SETUP_TOKEN` must be 24+ characters and is also required with
  `NODE_ENV=production` outside Vercel.
- **Garmin app 1.2:** PAIR WATCH screen with the code and automatic polling,
  station name under FROM PHONE, empty bundled catalog (`build-catalog.mjs`
  now reads an admin EXPORT).
- **Private image storage.** New covers and drawings go to a private Vercel
  Blob store and are served by `/api/images` after the same access check.
  SETTINGS → IMAGES moves existing ones; EXPORT puts them back inline.
- **Stale-save merge.** A save that hits `409` is merged three-way with the
  latest catalog; the admin is asked only when the same record changed on both
  sides, when a new angle sits on a hold the other admin deleted, or when both
  added a hold with the same name.
- Docs: `docs/WATCH_SETUP.md`, `docs/MULTI_OPERATOR.md`, deploy / first run /
  upgrade in `docs/OPERATIONS.md`.

### Changed
- `POST /api/watch` without a session is gone (closes D15); the watch API is
  `GET /api/watch` with a paired token.
- Expired `login_attempts` rows are swept on successful sign-in (F5).
- Client IP for throttling prefers `x-vercel-forwarded-for`.
- `api/**/*.test.js` excluded from deployed functions (`.vercelignore`).

## Garmin app v1.1

### Added
- Auto-advance after a cut (BIG MODE and LIST): the angle stays green for
  0.7 s, then one short vibration and a jump to the next open angle. A second
  START skips the wait; moving by hand or leaving cancels it. With nothing open
  below, the jump goes back to the first missed angle.
- ALL DONE with one long vibration when the last angle is cut.
- ABOUT item on the holds screen: saw blade icon, version 1.1 and a short
  description. App version set in the manifest (`1.1.0`).
- Docs: `docs/CUTTING.md` (MAIN / STEFAN set-ups, cutting angles above 45°),
  web and watch screenshots, rewritten README and `garmin/README.md`.

### Changed
- Launcher icon: a saw blade with teeth instead of the angle sign
  (`garmin/tools/build-icon.py`).
- Repository renamed to `Angles-proto-garmin-app`.

## Unreleased

### Added
- Garmin watch app (`garmin/`, Connect IQ, Instinct 3 AMOLED 45mm): pick holds,
  BIG MODE (one large angle per screen), colored list (green = cut,
  red = missed), progress saved on the watch, separate RESET PROGRESS and
  RESET HOLDS (both ask for confirmation), double vibration when an angle
  is marked while an earlier one of the same saw is still open.
  Holds and LIST screens are custom-drawn (no Instinct 3 subscreen circle);
  new angle launcher icon.
- **Send to watch** button next to print on the main page.
- `GET/POST /api/watch`: compact catalog (~3.5 KB, no images) and the last
  selection sent to the watch; new `watch_selection` table.

### Changed
- Dependency updates to clear `npm audit` (vite, undici, browserslist,
  brace-expansion).

## v1.5

The shared-backend, multi-user milestone: the catalog moved from browser
`localStorage` to a shared Neon Postgres database behind same-origin Vercel
Functions, with server-verified admin sessions and an audit log.

### Added
- Shared catalog backend: public read via `GET /api/state`, authenticated
  admin write via `PUT /api/state`, stored in Neon Postgres as a single JSON
  document.
- Named admin users (`Tomek`, `Alessandro`, `Artsi`) seeded by
  `npm run db:setup` from explicit env passwords.
- httpOnly HMAC-signed session cookie for admin auth; server-side scrypt
  password hashes.
- Change history: `GET /api/history` plus an admin `HISTORY` view showing who
  changed what and when.
- Change notification toast when another user has updated the database.
- Distributed, Neon-backed login rate limiting (per IP + username, 15-minute
  window, fail-open).
- Backup & restore runbook (`docs/OPERATIONS.md`).
- CI workflow (`lint`, `test`, `build`, `npm audit`, gitleaks secret scan) and
  Dependabot config.

### Changed
- Translated the UI to English and reworked the admin layout.
- Catalog persistence moved off `localStorage` onto the shared database;
  optimistic concurrency enforced via an `app_state.revision` token.
- Mobile/responsive polish: full-width change-history view, narrower
  MAIN/STEFAN cards, collapsible mobile history rows, refined focus styling.
- Import accepts only raster image data URLs (SVG rejected); size caps applied
  before and after sanitization.

### Fixed
- v2 export/import: unwrap the `{ data }` envelope before version detection so
  v2 backups import correctly (guarded by a regression test).
- Bundler shebang crash: extracted seed-password logic out of the build path.
- Recovery toast copy that read as an unfinished sentence.
- Restored the keyboard `:focus-visible` ring and removed `document.write`
  usage in print (a11y / hardening).

### Known issues
- On a stale-revision (`409`) save the user must manually reload before
  retrying; the draft is kept but the revision is not auto-refreshed.
- The login throttle fails open if its store is unavailable, and is per-IP, so
  IP rotation still gets fresh attempts.
- Expired `login_attempts` rows are not pruned on a schedule (negligible at
  workshop scale).
- Cover/drawing images are base64 inside the catalog JSON, so payload size is
  dominated by image data at runtime.

See [`docs/RELEASE_NOTES.md`](docs/RELEASE_NOTES.md) for a narrative summary and
[`docs/ROADMAP.md`](docs/ROADMAP.md) for what is planned next.
