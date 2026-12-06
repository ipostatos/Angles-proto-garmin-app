import { describe, it, expect } from 'vitest';
import { aiChips, draftToState } from './aiDraft.js';
import { problems } from './editorModel.js';

const rows = [{ value: 36.2, saw: 'main' }, { value: 24, saw: 'main' }, { value: 18.4, saw: 'stefan' }];
const chips = aiChips(rows);

describe('AI draft -> editor', () => {
    it('chip ids match the server format', () => {
        expect(chips.map(c => c.id)).toEqual(['m36.2', 'm24', 's18.4']);
    });

    it('fits into the sheet, welds shared corners, keeps every angle on its edge', () => {
        // two triangles sharing an edge, the second one off by a few units
        const draft = {
            parts: [
                { points: [{ x: 0, y: 400 }, { x: 200, y: 0 }, { x: 200, y: 400 }] },
                { points: [{ x: 201, y: 1 }, { x: 400, y: 400 }, { x: 199, y: 401 }] },
            ],
            labels: [
                { angle: 's18.4', od: false, edges: [{ part: 0, edge: 0 }] },
                { angle: 'm24', od: false, edges: [{ part: 1, edge: 0 }] },
                { angle: 'm36.2', od: true, edges: [{ part: 0, edge: 2 }, { part: 1, edge: 1 }] },
            ],
        };
        const st = draftToState(draft, chips);
        expect(st.parts).toHaveLength(2);
        expect(st.parts[1][0]).toEqual(st.parts[0][1]);   // welded
        expect(st.parts[1][2]).toEqual(st.parts[0][2]);
        for (const [x, y] of st.parts.flat()) {
            expect(x).toBeGreaterThanOrEqual(290); expect(x).toBeLessThanOrEqual(1710);
            expect(y).toBeGreaterThanOrEqual(170); expect(y).toBeLessThanOrEqual(950);
        }
        expect(st.labels.map(l => [l.v, l.s, l.od, l.edges])).toEqual([
            [18.4, true, false, ['0:0']], [24, false, false, ['1:0']], [36.2, false, true, ['0:2', '1:1']],
        ]);
        expect(problems(st, rows)).toEqual([]);
    });

    it('a shared edge named from both parts is one edge, labelled once', () => {
        const draft = {
            parts: [
                { points: [{ x: 0, y: 400 }, { x: 200, y: 0 }, { x: 200, y: 400 }] },
                { points: [{ x: 200, y: 0 }, { x: 400, y: 400 }, { x: 200, y: 400 }] },
            ],
            labels: [{ angle: 'm24', od: false, edges: [{ part: 0, edge: 1 }, { part: 1, edge: 2 }] }],
        };
        expect(draftToState(draft, chips).labels[0].edges).toEqual(['0:1']);
    });
});
