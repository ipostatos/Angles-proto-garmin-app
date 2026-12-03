# Mathematical model

What the app computes, in what units, and what it deliberately does not do.
Code: `src/core` (Angles Core). Tests: `src/core/core.test.ts`,
`tests/golden/*`.

## 1. Quantities

| Quantity | Unit | Range | Source |
|---|---|---|---|
| Angle value | degrees, as typed by the admin | 0..90 after sanitizing | catalog (`angles[].value`) |
| Set-up | `main` or `stefan` | | catalog (`angles[].saw`) |

There are no lengths, radians or coordinates in the app. The type `Degrees`
in `src/core/types.ts` documents the unit; no conversion functions exist
because nothing converts.

## 2. What the stored number means (open)

- **MAIN** (panel flat): the value is the bevel the saw is set to. The saw
  tilts 0..45°.
- **STEFAN** (panel clamped upright): the catalog stores the **edge** angle;
  the operator sets the **blade tilt** `90° − edge` (`sawSetting` in
  `src/core/setting.ts`). Confirmed by the workshop 2026-12-03; operator
  screens and the watch show only the tilt, the admin page the edge.
  A STEFAN edge under 45° gives a tilt above 45°, which the saw cannot reach:
  it is shown as computed, never corrected. The first jobs after release
  should be checked against the scale at the saw.

Geometric angle and saw scale reading are not assumed to be the same thing.

## 3. Rules

**Cut order** (`compareCutRows`, `sortCutRows`). Rows of one set-up are
ordered by saw setting (blade tilt; ascending or descending), ties by hold name with
`String.prototype.localeCompare` in the device locale. Default for both
set-ups, on the website and on the watch: high to low (`DEFAULT_SORT`,
confirmed by the workshop 2026-12-03). On the watch ties keep catalog
order (risk R4). Each angle is ticked on its own on both devices.

**Work front** (`workFrontStatus`). For an ordered list and a set of done
rows: the front is the last done row; `next` is the first open row after the
front; open rows before the front are `skipped`; the rest are `open`.
Invariants (tested on random input): at most one `next`; no `skipped` row
after the front; with nothing done, the first row is `next`.

**Label** (`formatAngle`). Whole numbers within 1e-9 print without decimals
(`45°`); everything else with one decimal via `toFixed(1)` (`28.2°`,
`22.25 → 22.3°`, `29.96 → 30.0°`). Display only; the stored value is never
rounded. The watch uses the same rule with a 0.001 tolerance.

**Sanitizing** (`domain/migration.js`, `AdminPage.jsx`). Values are parsed
with `,` accepted as decimal separator, clamped to 0..90; a non-number in
stored data becomes 0 (risk R5).

## 4. Precision

- Internal: IEEE double, values used as typed; no intermediate rounding.
- Display: 1 decimal place.
- Machine: the real tolerance of the saw scale is unknown here. The app does
  not claim any precision beyond what the admin typed.

## 5. Edge cases covered by tests

Equal values (tie-break), 0°, 90°, decimals, `-0`, numeric strings, values
just off an integer (`30.0000000001`), empty job, all done, last row done
first. Fixtures: `tests/fixtures/cut-order-cases.json` (demo data only).

## 6. Golden master

`tests/golden/legacy.js` holds verbatim copies of the code on main at
`41b85d3`. The core must return the same result on the fixtures and on 2000
seeded random jobs. Agreement with old code proves the move changed nothing;
it does not prove the rules are right for the workshop. That is what R1–R3
are for.
