import { describe, it, expect } from 'vitest';
import fixtures from '../../tests/fixtures/cut-order-cases.json';
import { legacySort, legacyWorkFront } from '../../tests/golden/legacy.js';
import { formatAngle, formatSetting, isWithinSawRange, parseAngleInput, orderCutRows, sawSetting, sortCutRows, workFrontStatus, type CutRow, type Saw, type SortDirection } from './index';

const rows = fixtures.rows as CutRow[];

// Small seeded PRNG so a failing random case can be reproduced.
function rng(seed: number) {
    let s = seed >>> 0;
    return () => {
        s = (s + 0x6d2b79f5) >>> 0;
        let t = s;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}

function randomJob(next: () => number): CutRow[] {
    const holds = ['Alpha', 'Bravo', 'charlie', 'Delta', 'echo', 'Zulu'];
    const values = [0, 5, 12.5, 22.25, 30, 30, 44.9, 45, 48.5, 60, 62, 89.9, 90];
    const n = Math.floor(next() * 25);
    return Array.from({ length: n }, (_, i) => ({
        id: `r${i}`,
        hold: holds[Math.floor(next() * holds.length)]!,
        // Legacy sorted the stored value; it matches the folded saw setting while
        // MAIN stays at or under 45 and STEFAN edges at or over 45 (tilt <= 45).
        ...((saw: Saw) => {
            const value = values[Math.floor(next() * values.length)]!;
            return { saw, value: saw === 'main' ? Math.min(value, 45) : Math.max(value, 45) };
        })((next() < 0.6 ? 'main' : 'stefan') as Saw),
    }));
}

describe('core: same answers as the frozen legacy code', () => {
    // MAIN: identical to legacy. STEFAN: since 2026-12-03 the order is by blade
    // tilt (90 - edge), so it is the legacy order of the opposite direction.
    const flip = (d: SortDirection): SortDirection => (d === 'asc' ? 'desc' : 'asc');
    const legacyDir = (saw: Saw, d: SortDirection) => (saw === 'stefan' ? flip(d) : d);

    for (const saw of ['main', 'stefan'] as const) {
        for (const dir of ['asc', 'desc'] as const) {
            it(`fixture order ${saw} ${dir}`, () => {
                const expected = (fixtures.order as Record<string, string[]>)[`${saw}_${legacyDir(saw, dir)}`];
                expect(sortCutRows(rows, saw, dir).map((r) => r.id)).toEqual(expected);
            });
        }
    }

    for (const c of fixtures.workFront) {
        it(`fixture work front: ${c.name}`, () => {
            const done = new Set(c.checked);
            expect(workFrontStatus(c.ids, (id) => done.has(id))).toEqual(c.status);
        });
    }

    for (const [input, label] of fixtures.labels as [unknown, string][]) {
        it(`fixture label ${JSON.stringify(input)}`, () => expect(formatAngle(input)).toBe(label));
    }

    it('2000 random jobs: order and work front match legacy', () => {
        const next = rng(20261203);
        for (let k = 0; k < 2000; k++) {
            const job = randomJob(next);
            for (const saw of ['main', 'stefan'] as const) {
                for (const dir of ['asc', 'desc'] as const) {
                    const got = sortCutRows(job, saw, dir);
                    const want = legacySort(job, saw, legacyDir(saw, dir));
                    expect(got.map((r) => r.id)).toEqual(want.map((r: CutRow) => r.id));

                    const done = new Set(got.filter(() => next() < 0.4).map((r) => r.id));
                    expect(workFrontStatus(got.map((r) => r.id), (id) => done.has(id)))
                        .toEqual(legacyWorkFront(want, done));
                }
            }
        }
    });
});

describe('core: invariants', () => {
    it('does not modify the input', () => {
        const copy = rows.map((r) => ({ ...r }));
        sortCutRows(rows, 'main', 'desc');
        orderCutRows(rows, 'asc');
        expect(rows).toEqual(copy);
    });

    it('desc order never goes up within a set-up (by saw setting)', () => {
        const values = sortCutRows(rows, 'main', 'desc').map((r) => r.value);
        for (let i = 1; i < values.length; i++) expect(values[i]!).toBeLessThanOrEqual(values[i - 1]!);
    });

    it('at most one row is "next", and nothing after the front is "skipped"', () => {
        const next = rng(7);
        for (let k = 0; k < 500; k++) {
            const ids = randomJob(next).map((r) => r.id);
            const done = new Set(ids.filter(() => next() < 0.5));
            const st = workFrontStatus(ids, (id) => done.has(id));
            expect(st.filter((s) => s === 'next').length).toBeLessThanOrEqual(1);
            const front = st.lastIndexOf('done');
            st.forEach((s, i) => { if (s === 'skipped') expect(i).toBeLessThan(front); });
        }
    });

    it('orderCutRows equals sortCutRows on a single set-up', () => {
        const stefan = rows.filter((r) => r.saw === 'stefan');
        expect(orderCutRows(stefan, 'desc')).toEqual(sortCutRows(rows, 'stefan', 'desc'));
    });
});

describe('core: saw setting (2026-12-03, fold above 45 since 2026-12-05)', () => {
    const cases: [Saw, number, number, string][] = [
        ['main', 30, 30, '30°'],
        ['main', 12.5, 12.5, '12.5°'],
        ['main', 62, 28, '28°'],
        ['stefan', 27.5, 27.5, '27.5°'],
        ['stefan', 30, 30, '30°'],
        ['stefan', 62, 28, '28°'],
        ['stefan', 48.5, 41.5, '41.5°'],
        ['stefan', 62.3, 90 - 62.3, '27.7°'],
        ['stefan', 45, 45, '45°'],
        ['stefan', 90, 0, '0°'],
    ];
    for (const [saw, value, setting, label] of cases) {
        it(`${saw} ${value} -> ${label}`, () => {
            expect(sawSetting({ saw, value })).toBe(setting);
            expect(formatSetting({ saw, value })).toBe(label);
        });
    }

    it('MAIN up to 45 shows the stored value unchanged', () => {
        for (let v = 0; v <= 45; v += 0.1) expect(formatSetting({ saw: 'main', value: v })).toBe(formatAngle(v));
    });

    it('no setting is ever above 45, on either saw', () => {
        for (const saw of ['main', 'stefan'] as Saw[]) {
            for (let v = 0; v <= 90; v += 0.1) expect(isWithinSawRange(sawSetting({ saw, value: v }))).toBe(true);
        }
        expect(isWithinSawRange(60)).toBe(false);
        expect(isWithinSawRange(45)).toBe(true);
        expect(isWithinSawRange(0)).toBe(true);
        expect(isWithinSawRange(Number.NaN)).toBe(false);
    });

    it('STEFAN edges under 45 (real catalog) are shown as is and sorted high to low', () => {
        const job: CutRow[] = [27.5, 41.7, 21.4, 30.6].map((value, i) => ({ id: `s${i}`, hold: 'H', value, saw: 'stefan' }));
        expect(sortCutRows(job, 'stefan', 'desc').map((r) => formatSetting(r))).toEqual(['41.7°', '30.6°', '27.5°', '21.4°']);
    });

    it('STEFAN high-to-low by tilt = low-to-high by edge', () => {
        const edges = sortCutRows(rows, 'stefan', 'desc').map((r) => r.value);
        for (let i = 1; i < edges.length; i++) expect(edges[i]!).toBeGreaterThanOrEqual(edges[i - 1]!);
    });
});

describe('core: parseAngleInput (no silent clamping, R5)', () => {
    const ok: [string, number][] = [['0', 0], ['90', 90], ['62', 62], ['62.5', 62.5], ['62,5', 62.5], [' 45 ', 45], ['-0', 0], ['.5', 0.5], ['62.', 62]];
    for (const [raw, v] of ok) {
        it(`accepts ${JSON.stringify(raw)}`, () => expect(parseAngleInput(raw)).toEqual({ ok: true, value: v }));
    }
    const bad: [unknown, string][] = [
        ['120', 'out_of_range'], ['90.01', 'out_of_range'], ['-5', 'out_of_range'],
        ['abc', 'not_a_number'], ['1e1', 'not_a_number'], ['6 2', 'not_a_number'], ['62°', 'not_a_number'], ['Infinity', 'not_a_number'],
        ['', 'empty'], ['   ', 'empty'], [null, 'empty'], [undefined, 'empty'],
    ];
    for (const [raw, reason] of bad) {
        it(`rejects ${JSON.stringify(raw)} as ${reason}`, () => expect(parseAngleInput(raw)).toEqual({ ok: false, reason }));
    }
    it('never returns -0', () => {
        const r = parseAngleInput('-0');
        expect(r.ok && Object.is(r.value, 0)).toBe(true);
    });
});
