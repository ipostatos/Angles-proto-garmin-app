// Golden master for the production cut-order rules as they existed on main
// (41b85d3) before they were moved into src/core. The frozen copies of that
// code live in ./legacy.js; the core module must give the same answer for the
// fixtures and for random input.
import { describe, it, expect } from 'vitest';
import fixtures from '../fixtures/cut-order-cases.json';
import { toAngleLabel } from '../../src/domain/angles.js';
import { legacySort, legacyWorkFront } from './legacy.js';

describe('golden master: legacy behaviour matches the frozen fixtures', () => {
    for (const [key, expected] of Object.entries(fixtures.order)) {
        const [saw, dir] = key.split('_');
        it(`order ${key}`, () => {
            expect(legacySort(fixtures.rows, saw, dir).map((r) => r.id)).toEqual(expected);
        });
    }

    for (const c of fixtures.workFront) {
        it(`work front: ${c.name}`, () => {
            const sorted = c.ids.map((id) => ({ id }));
            expect(legacyWorkFront(sorted, new Set(c.checked))).toEqual(c.status);
        });
    }

    for (const [input, label] of fixtures.labels) {
        it(`label ${JSON.stringify(input)} -> ${label}`, () => {
            expect(toAngleLabel(input)).toBe(label);
        });
    }
});
