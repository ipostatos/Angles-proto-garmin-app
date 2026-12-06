import { describe, it, expect } from 'vitest';
import {
    addPart, autoLabelAt, canonicalEdge, catalogChips, clearEdge, emptyState, fromSpec, moveLabel, moveVertex,
    nearestEdge, problems, removePart, setEdgeAngle, snapPoint, storedSpec, toSpec, validSheetSpec,
} from './editorModel.js';
import { buildSheet } from './buildSheet.js';
import { validEdgeDrawing } from '../edgeDrawing.js';

// Sample hold (made up): two triangles sharing the edge (600,300)-(600,700).
const rows = [
    { value: 36.2, saw: 'main' }, { value: 24, saw: 'main' }, { value: 18.4, saw: 'stefan' },
];
const left = [[300, 700], [600, 300], [600, 700]];
const right = [[600, 300], [900, 700], [600, 700]];
const twoParts = () => addPart(addPart(emptyState(), left), right);

describe('sheet editor model', () => {
    it('snaps to the grid, and to a nearby corner first', () => {
        expect(snapPoint([], [307, 693])).toEqual([300, 700]);
        expect(snapPoint([left], [611, 311])).toEqual([600, 300]);
    });

    it('a part needs three corners', () => {
        expect(addPart(emptyState(), [[0, 0], [1, 1]]).parts).toHaveLength(0);
        expect(twoParts().parts).toHaveLength(2);
    });

    it('a shared line is one edge for the editor', () => {
        const st = twoParts();
        // right[2]->right[0] is (600,700)->(600,300): same line as left[1]->left[2]
        expect(canonicalEdge(st.parts, '1:2')).toBe('0:1');
        expect(nearestEdge(st.parts, [603, 500], 20)).toBe('0:1');
        expect(nearestEdge(st.parts, [750, 400], 20)).toBe(null);
    });

    it('one label per edge; a new angle replaces the old one', () => {
        let st = setEdgeAngle(twoParts(), '0:0', { v: 18.4, s: true });
        st = setEdgeAngle(st, '0:0', { v: 36.2, s: false });
        expect(st.labels).toEqual([{ v: 36.2, s: false, od: false, at: null, edges: ['0:0'] }]);
        expect(clearEdge(st, '0:0').labels).toEqual([]);
    });

    it('removing a part drops its labels and renumbers the rest', () => {
        let st = setEdgeAngle(twoParts(), '0:0', { v: 18.4, s: true });
        st = setEdgeAngle(st, '1:0', { v: 24, s: false });
        const after = removePart(st, 0);
        expect(after.parts).toEqual([right]);
        expect(after.labels).toEqual([{ v: 24, s: false, od: false, at: null, edges: ['0:0'] }]);
    });

    it('moving a corner moves it in every part', () => {
        const st = moveVertex(twoParts(), [600, 300], [620, 280]);
        expect(st.parts[0][1]).toEqual([620, 280]);
        expect(st.parts[1][0]).toEqual([620, 280]);
    });

    it('auto label sits outside the parts', () => {
        const st = twoParts();
        const at = autoLabelAt(st.parts, '0:0');
        expect(at[0]).toBeLessThan(450);   // left of the left slope
        expect(at[1]).toBeLessThan(500);
    });

    it('chips are the hold catalog, MAIN first, high to low', () => {
        expect(catalogChips([...rows, { value: 24, saw: 'main' }])).toEqual([
            { v: 36.2, s: false }, { v: 24, s: false }, { v: 18.4, s: true },
        ]);
    });

    it('lists catalog angles that are not on the drawing yet', () => {
        let st = setEdgeAngle(twoParts(), '0:0', { v: 18.4, s: true });
        expect(problems(st, rows)).toEqual(['Not on the drawing yet: 36.2°, 24°']);
        st = setEdgeAngle(setEdgeAngle(st, '0:2', { v: 36.2, s: false }), '1:0', { v: 24, s: false });
        expect(problems(st, rows)).toEqual([]);
        expect(problems(emptyState(), [])).toEqual(['Draw at least one part.']);
    });

    it('spec -> sheet -> valid interactive drawing, catalog ✓', () => {
        let st = setEdgeAngle(twoParts(), '0:0', { v: 18.4, s: true });
        st = setEdgeAngle(setEdgeAngle(st, '0:2', { v: 36.2, s: false }), '1:0', { v: 24, s: false });
        st = moveLabel(st, 2, [1100, 400]);
        const spec = toSpec(st, { title: 'Sample', rows });
        expect(validSheetSpec(spec)).toBe(true);
        const { svg, catalog } = buildSheet(spec);
        expect(catalog.ok).toBe(true);
        expect(svg).toContain('>Sample<');
        expect(svg).toContain('18,4°');
        expect(svg).toContain('(S)');
        expect(svg).not.toMatch(/DATE|REDRAWN/);
        const round = fromSpec(storedSpec(spec));
        expect(round.parts).toEqual(st.parts);
        expect(round.labels.map(l => [l.v, l.s, l.edges])).toEqual(st.labels.map(l => [l.v, l.s, l.edges]));
        expect(round.labels[2].at).toEqual([1100, 400]);
    });

    it('stored spec accepts plain numbers only', () => {
        expect(validSheetSpec(null)).toBe(false);
        expect(validSheetSpec({ parts: [[[0, 0], [1, 1]]], labels: [] })).toBe(false);
        expect(validSheetSpec({ parts: [left], labels: [{ v: 120, s: false, at: [1, 1], to: [[1, 1]] }] })).toBe(false);
        expect(validSheetSpec({ parts: [left], labels: [{ v: 12, s: 'yes', at: [1, 1], to: [[1, 1]] }] })).toBe(false);
        expect(validSheetSpec({ parts: [left], labels: [{ v: 12, s: false, at: [1, 1], to: [[1, 1]] }] })).toBe(true);
    });
});

describe('generated sheet becomes the interactive map', () => {
    it('readEdgeDrawing accepts the generated SVG', async () => {
        const { readEdgeDrawing } = await import('../edgeDrawing.js');
        let st = setEdgeAngle(twoParts(), '0:0', { v: 18.4, s: true });
        st = setEdgeAngle(setEdgeAngle(st, '0:2', { v: 36.2, s: false }), '0:1', { v: 24, s: false });
        const { svg } = buildSheet(toSpec(st, { title: 'Sample', rows }));
        const sheet = readEdgeDrawing(svg, 'Sample');
        expect(validEdgeDrawing(sheet)).toBe(true);
        expect(sheet.labels.map(l => [l.value, l.mode]).sort()).toEqual([[18.4, 'stefan'], [24, 'main'], [36.2, 'main']]);
    });
});
