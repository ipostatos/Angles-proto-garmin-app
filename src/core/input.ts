import type { Degrees } from './types';

/** Range an admin may type for a catalog angle (edge angle, degrees). */
export const MIN_ANGLE: Degrees = 0;
export const MAX_ANGLE: Degrees = 90;

export type AngleInput =
    | { readonly ok: true; readonly value: Degrees }
    | { readonly ok: false; readonly reason: 'empty' | 'not_a_number' | 'out_of_range' };

/**
 * Parse what an admin typed for an angle. "62", "62.5" and "62,5" are
 * accepted. Values outside 0..90 are REJECTED, not clamped: a typo like 120
 * must not turn into a plausible 90 (workshop decision 2026-12-03, R5).
 */
export function parseAngleInput(raw: unknown): AngleInput {
    const s = String(raw ?? '').trim();
    if (!s) return { ok: false, reason: 'empty' };
    if (!/^[+-]?(\d+([.,]\d*)?|[.,]\d+)$/.test(s)) return { ok: false, reason: 'not_a_number' };
    const v = Number(s.replace(',', '.'));
    if (!Number.isFinite(v)) return { ok: false, reason: 'not_a_number' };
    if (v < MIN_ANGLE || v > MAX_ANGLE) return { ok: false, reason: 'out_of_range' };
    return { ok: true, value: v === 0 ? 0 : v };
}
