/**
 * Angles Core: production rules of the cut list, free of React, the DOM,
 * storage and the network. Everything here runs the same in the browser,
 * in Node and in tests.
 *
 * Units: every angle in this module is a bevel angle in DEGREES, exactly as
 * it is stored in the catalog. No conversion to radians or to a saw scale
 * happens anywhere in the app today (see docs/production/MATHEMATICAL_MODEL.md).
 */

/** Degrees as stored in the catalog, 0..90 after sanitizing. */
export type Degrees = number;

/** The two clamping set-ups of the saw. */
export type Saw = 'main' | 'stefan';

export type SortDirection = 'asc' | 'desc';

/** One angle row of a job: an angle of a hold on one set-up. */
export interface CutRow {
    readonly id: string;
    readonly hold: string;
    readonly value: Degrees;
    readonly saw: Saw;
}

/**
 * Status of a row in work mode.
 * - done: ticked off
 * - next: the first open row after the work front
 * - skipped: still open, but a later row is already done
 * - open: not reached yet
 */
export type CutStatus = 'done' | 'next' | 'skipped' | 'open';
