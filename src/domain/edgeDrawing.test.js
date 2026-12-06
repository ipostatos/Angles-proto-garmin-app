import { describe, expect, it } from 'vitest';
import {
    computeSheetBoxes,
    describeCatalogDiff,
    findLabelModeForRow,
    matchesCut,
    ownerPartsForEdges,
    readEdgeDrawing,
    readSpecDrawing,
} from './edgeDrawing.js';
import { migrateAndSanitize } from './migration.js';

const svg = `<svg xmlns="http://www.w3.org/2000/svg">
<g id="part-fills">
  <polygon points="0,0 100,0 100,50 0,50"/>
  <polygon points="0,50 100,50 100,120 0,120"/>
</g>
<g id="edges-main">
  <line x1="0" y1="0" x2="100" y2="0"/>
  <line x1="0" y1="50" x2="100" y2="50"/>
  <line x1="0" y1="120" x2="100" y2="120"/>
</g>
<g id="callouts">
  <line x1="40" y1="20" x2="40" y2="0" marker-end="url(#ak)"/>
  <text x="50" y="10">22°</text>
  <polyline points="0,10 30,10 40,50" marker-end="url(#ar)"/>
  <text x="0" y="10">22° (S)</text>
  <polyline points="0,140 30,140 50,120" marker-end="url(#ag)"/>
  <text x="0" y="135">12,5° (OD)</text>
</g>
<g id="title-block"><text>Test</text></g>
</svg>`;

describe('CAD edge mappings', () => {
    it('parses parts, edges, MAIN/STEFAN/OD labels and sanitizes through migration', () => {
        const sheet = readEdgeDrawing(svg, 'Test');
        expect(sheet.parts).toHaveLength(2);
        const [stefanLabel] = sheet.labels.filter(l => matchesCut(l, { saw: 'stefan', value: 22 }));
        expect(stefanLabel.targets[0][0]).toBe(1);
        expect(matchesCut(stefanLabel, { saw: 'stefan', value: 68 })).toBe(false);

        expect(findLabelModeForRow(sheet, { saw: 'main', value: 12.5 })).toBe('reverse');
        expect(ownerPartsForEdges(sheet, new Set([0]))).toEqual(new Set([0]));
        expect(ownerPartsForEdges(sheet, new Set([1]))).toEqual(new Set([0, 1]));

        const { fullBox, focusBox } = computeSheetBoxes(sheet, new Set([2]), [sheet.labels[2]]);
        expect(focusBox.w).toBeLessThanOrEqual(fullBox.w);

        const db = { version: 2, holds: [{ id: 'h', name: 'Test', edgeDrawing: sheet }], angles: [] };
        expect(migrateAndSanitize(db).holds[0].edgeDrawing).toEqual(sheet);

        sheet.labels[0].targets[0][0] = 100;
        expect(migrateAndSanitize(db).holds[0].edgeDrawing).toBeUndefined();
    });

    it('imports directly from spec JSON and produces clear catalog diffs', () => {
        const specJson = JSON.stringify({
            title: 'Demo Hold',
            parts: [[[100, 100], [300, 100], [200, 260]]],
            labels: [
                { v: 25.5, s: false, at: [140, 80], to: [[200, 100]] },
                { v: 30, s: true, at: [280, 200], to: [[250, 180]] },
            ],
        });
        const sheet = readSpecDrawing(specJson, 'Demo Hold');
        expect(sheet.parts).toHaveLength(1);
        expect(sheet.edges).toHaveLength(3);
        expect(describeCatalogDiff(sheet, [
            { saw: 'main', value: 25.5 },
            { saw: 'stefan', value: 30 },
        ])).toBeNull();
        const diff = describeCatalogDiff(sheet, [{ saw: 'main', value: 25.5 }]);
        expect(diff).toContain('STEFAN 30°');
    });

    it('refuses another hold, an off-edge endpoint and an ambiguous endpoint', () => {
        expect(() => readEdgeDrawing(svg, 'Other')).toThrow();
        expect(() => readEdgeDrawing(svg.replace('40,50', '40,45'), 'Test')).toThrow();
        expect(() => readEdgeDrawing(svg.replaceAll('y1="50"', 'y1="0"').replaceAll('y2="50"', 'y2="0"'), 'Test')).toThrow();
    });
});
