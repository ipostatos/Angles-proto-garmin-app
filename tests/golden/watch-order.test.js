// Reference port of the Garmin watch cut list (garmin/source/Progress.mc,
// addSaw + done keys, version 1.3) fed by api/watch.js toWatchCatalog. It pins how the
// watch orders angles today so that differences from the website are visible
// in tests, not only in prose. See docs/audit/RISK_REGISTER.md R1-R3.
//
// Nothing here changes behaviour: the watch code is Monkey C and is not
// executed by this suite. If Progress.mc changes, update this port with it.
import { describe, it, expect } from 'vitest';
import fixtures from '../fixtures/cut-order-cases.json';
import { toWatchCatalog } from '../../api/watch.js';
import { DEFAULT_SORT, sawSetting, sortCutRows } from '../../src/core/index.ts';

function watchEntries(catalogRows) {
    const entries = [];
    const addSaw = (col, saw, ascending) => {
        const list = [];
        for (const row of catalogRows) for (const v of row[col]) list.push([v, row[0]]);
        // insertion sort, stable, strict comparison: equal values keep input order
        for (let i = 1; i < list.length; i++) {
            const cur = list[i];
            let j = i - 1;
            while (j >= 0 && (ascending ? list[j][0] > cur[0] : list[j][0] < cur[0])) {
                list[j + 1] = list[j];
                j--;
            }
            list[j + 1] = cur;
        }
        const seen = new Map();
        for (const [v, hold] of list) {
            const key = `${saw}|${hold}|${v.toFixed(1)}`;
            const n = (seen.get(key) ?? 0) + 1;
            seen.set(key, n);
            entries.push({ saw, value: v, hold, key: n === 1 ? key : `${key}#${n}` });
        }
    };
    addSaw(1, 'MAIN', false);
    addSaw(2, 'STEFAN', false);
    return entries;
}

function demoCatalog() {
    const names = [...new Set(fixtures.rows.map((r) => r.hold))];
    const holds = names.map((name) => ({ id: `h_${name}`, name }));
    const angles = fixtures.rows.map((r) => ({ id: r.id, holdId: `h_${r.hold}`, value: r.value, saw: r.saw }));
    return { holds, angles };
}

describe('watch cut list (port of Progress.mc)', () => {
    const entries = watchEntries(toWatchCatalog(demoCatalog()));

    it('MAIN runs high to low, like the website default', () => {
        const main = entries.filter((e) => e.saw === 'MAIN').map((e) => `${e.value}:${e.hold}`);
        expect(main).toEqual(['45:Alpha', '30:Alpha', '30:Alpha', '30:Bravo', '12.5:Charlie', '0:Bravo']);
    });

    it('R1/R3 (resolved 2026-12-03): STEFAN shows blade tilt, high to low, same on watch and website', () => {
        const watch = entries.filter((e) => e.saw === 'STEFAN').map((e) => e.value);
        expect(watch).toEqual([41.5, 28, 28]); // edges 48.5, 62, 62
        const web = sortCutRows(fixtures.rows, 'stefan', DEFAULT_SORT.stefan).map((r) => sawSetting(r));
        expect(web).toEqual(watch);
        const webMain = sortCutRows(fixtures.rows, 'main', DEFAULT_SORT.main).map((r) => r.value);
        expect(webMain).toEqual(entries.filter((e) => e.saw === 'MAIN').map((e) => e.value));
    });

    it('R2 (resolved 2026-12-03, watch 1.3): the same angle twice in one hold gets two "done" keys', () => {
        const keys = entries.filter((e) => e.saw === 'MAIN' && e.hold === 'Alpha' && e.value === 30).map((e) => e.key);
        // first keeps the 1.2 key, so marks saved before the update still match
        expect(keys).toEqual(['MAIN|Alpha|30.0', 'MAIN|Alpha|30.0#2']);
    });

    it('every watch entry has its own key', () => {
        const keys = entries.map((e) => e.key);
        expect(new Set(keys).size).toBe(keys.length);
    });
});
