import { sawSetting } from './setting';
import type { CutRow, CutStatus, Saw, SortDirection } from './types';

/**
 * Default cut order of each set-up: blade tilt high to low, so the tilt moves
 * in one direction through the job. Confirmed by the workshop on 2026-12-03.
 * For STEFAN that is edge angle low to high (tilt = 90 - edge). The watch
 * receives tilts from /api/watch and sorts high to low (Progress.mc).
 */
export const DEFAULT_SORT: Readonly<Record<Saw, SortDirection>> = Object.freeze({
    main: 'desc',
    stefan: 'desc',
});

/**
 * Comparator of the cut list: by saw setting (blade tilt, see sawSetting),
 * then by hold name. For MAIN the setting is the stored value, so MAIN order
 * is unchanged from 41b85d3; for STEFAN it is 90 - value.
 *
 * Kept identical to the code it replaces (App.jsx, WorkModeOverlay.jsx at
 * 41b85d3), including `localeCompare` with the device's default locale for
 * the tie-break. That tie-break can differ between devices with different
 * languages; see docs/audit/RISK_REGISTER.md (R4) before changing it.
 */
export function compareCutRows(x: CutRow, y: CutRow, direction: SortDirection): number {
    const byValue = direction === 'asc'
        ? sawSetting(x) - sawSetting(y)
        : sawSetting(y) - sawSetting(x);
    return byValue || x.hold.localeCompare(y.hold);
}

/** Rows of one set-up in cut order. Does not modify the input. */
export function sortCutRows<T extends CutRow>(rows: readonly T[], saw: Saw, direction: SortDirection): T[] {
    return rows.filter((r) => r.saw === saw).sort((x, y) => compareCutRows(x, y, direction));
}

/** Rows already filtered to one set-up, in cut order. Does not modify the input. */
export function orderCutRows<T extends CutRow>(rows: readonly T[], direction: SortDirection): T[] {
    return [...rows].sort((x, y) => compareCutRows(x, y, direction));
}

/**
 * Work-mode status of each row of one ordered list.
 *
 * The work front is the last row that is done. "Next" is the first open row
 * after the front, so it never points at a row that was already jumped past.
 * Open rows before the front are "skipped": the saw has already moved past
 * their setting.
 */
export function workFrontStatus(ids: readonly string[], isDone: (id: string) => boolean): CutStatus[] {
    let front = -1;
    for (let j = ids.length - 1; j >= 0; j--) {
        if (isDone(ids[j]!)) { front = j; break; }
    }
    let next = -1;
    for (let j = front + 1; j < ids.length; j++) {
        if (!isDone(ids[j]!)) { next = j; break; }
    }
    return ids.map((id, i): CutStatus => {
        if (isDone(id)) return 'done';
        if (i === next) return 'next';
        return i < front ? 'skipped' : 'open';
    });
}
