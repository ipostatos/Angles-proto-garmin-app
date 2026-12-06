// Parity with the approved drawing.py: with the same (Arial Narrow) metrics the
// port must draw the same sheet as the Python generator did for every real
// spec. The specs and sheets are private and live only on the owner's
// computer: set ANGLES_DRAWINGS_DIR to run it; it is skipped anywhere else (CI).
import { describe, it, expect } from 'vitest';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import { buildSheet } from './buildSheet.js';
import { ARIAL_NARROW } from './textMetrics.js';

const DIR = process.env.ANGLES_DRAWINGS_DIR || '';
const specs = DIR && existsSync(`${DIR}/specs`) ? readdirSync(`${DIR}/specs`).filter(f => f.endsWith('.json')).sort() : [];

// Split into number tokens and the text between them.
const tokens = svg => {
    const out = [];
    let last = 0;
    for (const m of svg.matchAll(/-?\d+(?:\.\d+)?/g)) {
        out.push(svg.slice(last, m.index), +m[0]);
        last = m.index + m[0].length;
    }
    out.push(svg.slice(last));
    return out;
};

describe.skipIf(!specs.length)('sheet generator matches drawing.py on the real sheets', () => {
    for (const f of specs) {
        it(f.replace('.json', ''), () => {
            const spec = JSON.parse(readFileSync(`${DIR}/specs/${f}`, 'utf8'));
            const want = tokens(readFileSync(`${DIR}/${f.replace('.json', '.svg')}`, 'utf8').replace(/\r\n/g, '\n').trim());
            const got = tokens(buildSheet(spec, { metrics: ARIAL_NARROW }).svg.trim());
            expect(got.length).toBe(want.length);
            let worst = 0, at = -1;
            for (let i = 0; i < want.length; i++) {
                if (typeof want[i] === 'string') { expect(got[i]).toBe(want[i]); continue; }
                const d = Math.abs(got[i] - want[i]);
                if (d > worst) { worst = d; at = i; }
            }
            expect(worst, `max diff at token ${at}: ${String(want.slice(Math.max(0, at - 3), at + 1).join(''))}`).toBeLessThanOrEqual(0.11);
        });
    }
});
