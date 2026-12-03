import type { CutRow, Degrees } from './types';

/**
 * What the operator sets on the saw for a catalog angle.
 *
 * The catalog stores the EDGE angle of the panel (as on the drawing).
 * - MAIN (panel flat): the blade tilt equals the edge angle.
 * - STEFAN (panel clamped upright): the blade tilt is the complement,
 *   tilt = 90 - edge (edge 62 -> tilt 28).
 * Confirmed by the workshop on 2026-12-03: operators see only the tilt.
 *
 * No rounding: 90 - 62.3 is used as computed; formatAngle rounds for display.
 * A result above SAW_MAX_TILT means the catalog value cannot be cut on that
 * set-up; it is shown as is (an impossible number) rather than corrected.
 */
export const SAW_MAX_TILT: Degrees = 45;

export function sawSetting(row: Pick<CutRow, 'saw' | 'value'>): Degrees {
    const v = Number(row.value);
    return row.saw === 'stefan' ? 90 - v : v;
}

export function isWithinSawRange(setting: Degrees): boolean {
    return Number.isFinite(setting) && setting >= 0 && setting <= SAW_MAX_TILT;
}
