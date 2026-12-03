import { describe, it, expect } from 'vitest';
import { render } from '@testing-library/react';
import { WorkModeOverlay } from './WorkModeOverlay.jsx';

// Light theme accents from WorkModeOverlay: next = #16a34a, skipped = #dc2626.
const NEXT = 'rgb(22, 163, 74)';
const SKIPPED = 'rgb(220, 38, 38)';

const main = [
    { id: 'm1', hold: 'Bravo', value: 30, saw: 'main' },
    { id: 'm2', hold: 'Alpha', value: 45, saw: 'main' },
    { id: 'm3', hold: 'Alpha', value: 12.5, saw: 'main' },
    { id: 'm4', hold: 'Charlie', value: 30, saw: 'main' },
];
const stefan = [
    { id: 's1', hold: 'Alpha', value: 48.5, saw: 'stefan' },
    { id: 's2', hold: 'Bravo', value: 62, saw: 'stefan' },
];

function rowsOf(container) {
    // each row is the div whose first span holds the angle label
    return [...container.querySelectorAll('span')]
        .filter((s) => s.textContent.endsWith('°'))
        .map((s) => {
            const row = s.parentElement;
            return { label: s.textContent, hold: s.nextSibling.textContent, accent: row.style.borderLeft };
        });
}

function renderOverlay(checked) {
    return render(
        <WorkModeOverlay
            main={main}
            stefan={stefan}
            checkedAngles={new Set(checked)}
            onToggleCheck={() => {}}
            onExit={() => {}}
            showSaved={() => {}}
            theme="light"
            onToggleTheme={() => {}}
        />,
    );
}

describe('WorkModeOverlay uses the core order and work front', () => {
    it('MAIN high to low; STEFAN shows blade tilt (90 - edge), high to low; first row of each is next', () => {
        const { container } = renderOverlay([]);
        const rows = rowsOf(container);
        expect(rows.map((r) => `${r.label} ${r.hold}`)).toEqual([
            '45° Alpha', '30° Bravo', '30° Charlie', '12.5° Alpha',
            '41.5° Alpha', '28° Bravo',
        ]);
        expect(rows[0].accent).toContain(NEXT);
        expect(rows[4].accent).toContain(NEXT);
    });

    it('a row jumped past is marked skipped, next is after the front', () => {
        const { container } = renderOverlay(['m2', 'm4']);
        const rows = rowsOf(container);
        expect(rows[1].hold).toBe('Bravo');
        expect(rows[1].accent).toContain(SKIPPED);
        expect(rows[3].accent).toContain(NEXT);
    });
});
