import { sawSetting } from './setting';
import type { CutRow } from './types';

/**
 * Display label of an angle: whole numbers without decimals ("45°"), anything
 * else with one decimal ("28.2°"). This is display precision only; the stored
 * value is never rounded.
 *
 * Identical to the former domain/angles.js toAngleLabel. Note that toFixed(1)
 * rounds 22.25 to "22.3" and 29.96 to "30.0" (not "30"). The watch uses the
 * same rule with a 0.001 tolerance instead of 1e-9 (garmin/source/Progress.mc).
 */
export function formatAngle(n: unknown): string {
    const v = Number(n);
    const isInt = Math.abs(v - Math.round(v)) < 1e-9;
    return isInt ? `${Math.round(v)}°` : `${v.toFixed(1)}°`;
}

/** Label of what the operator sets on the saw for a row (see sawSetting). */
export function formatSetting(row: Pick<CutRow, 'saw' | 'value'>): string {
    return formatAngle(sawSetting(row));
}

export function clamp(n: number, min: number, max: number): number {
    return Math.max(min, Math.min(max, n));
}
