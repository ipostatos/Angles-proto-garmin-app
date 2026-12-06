import React from 'react';
import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import { InteractiveEdgeBlueprint } from './InteractiveEdgeBlueprint.jsx';

// Three horizontal edges; 22° MAIN sits on the lower two, 30° MAIN on the top one.
const sheet = {
    version: 1,
    edges: [[0, 0, 100, 0], [0, 160, 100, 160], [0, 80, 100, 80]],
    labels: [
        { mode: 'main', value: 22, at: [10, 40], targets: [[1, 15, 40, 35, 160], [2, 15, 40, 35, 80]] },
        { mode: 'main', value: 30, at: [10, 20], targets: [[0, 15, 20, 35, 0]] },
    ],
};
const rows = [
    { id: 'a', holdId: 'h', saw: 'main', value: 22 },
    { id: 'b', holdId: 'h', saw: 'main', value: 30 },
];
const numbers = c => [...c.querySelectorAll('[data-edge-number]')].map(g => ({
    n: Number(g.getAttribute('data-edge-number')),
    y: Number(g.querySelector('line').getAttribute('y1')),
})).sort((a, b) => a.n - b.n);

describe('one cut on several edges', () => {
    it('numbers the edges top to bottom and shows ×N', () => {
        const { container } = render(<InteractiveEdgeBlueprint sheet={sheet} holdName="H" activeRow={rows[0]} holdRows={rows} />);
        expect(numbers(container)).toEqual([{ n: 1, y: 80 }, { n: 2, y: 160 }]);
        expect(screen.getByTitle('Cut 2 edges at this angle').textContent).toBe('×2');
    });

    it('shows no numbers for a cut on a single edge', () => {
        const { container } = render(<InteractiveEdgeBlueprint sheet={sheet} holdName="H" activeRow={rows[1]} holdRows={rows} />);
        expect(numbers(container)).toEqual([]);
        expect(screen.queryByTitle(/Cut \d+ edges/)).toBeNull();
    });
});
