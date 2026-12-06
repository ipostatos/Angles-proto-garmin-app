import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DrawingViewerCard } from './DrawingViewerCard.jsx';

// One 22° cut on two edges at opposite ends of a wide sheet, plus a 30° cut.
const sheet = {
    version: 1,
    edges: [[0, 0, 100, 0], [1900, 0, 2000, 0], [900, 600, 1000, 600]],
    labels: [
        { mode: 'main', value: 22, at: [500, 300], targets: [[0, 500, 308, 50, 0], [1, 500, 308, 1950, 0]] },
        { mode: 'main', value: 30, at: [950, 400], targets: [[2, 950, 408, 950, 600]] },
    ],
};
const rows = [
    { id: 'a', holdId: 'h', saw: 'main', value: 22 },
    { id: 'b', holdId: 'h', saw: 'main', value: 30 },
];
const viewBox = () => screen.getByRole('img', { name: /Drawing/ }).getAttribute('viewBox');
const card = (extra = {}) => (
    <DrawingViewerCard
        src={null}
        styles={{}}
        onPrint={vi.fn()}
        onZoom={vi.fn()}
        interactive={{ sheet, holdName: 'H', activeRow: rows[0], holdRows: rows, coverImage: 'data:image/png;base64,AA==', onStepRow: vi.fn(), ...extra }}
    />
);

describe('edge map buttons', () => {
    it('Focus steps through far-apart groups of edges, then back to the whole hold', () => {
        render(card());
        const full = viewBox();
        fireEvent.click(screen.getByRole('button', { name: 'Focus' }));
        const first = viewBox();
        fireEvent.click(screen.getByRole('button', { name: 'Focus 1/2' }));
        const second = viewBox();
        expect(new Set([full, first, second]).size).toBe(3);
        expect(Number(first.split(' ')[0])).toBeLessThan(Number(second.split(' ')[0]));
        fireEvent.click(screen.getByRole('button', { name: 'Focus 2/2' }));
        expect(viewBox()).toBe(full);
        expect(screen.getByRole('button', { name: 'Focus' })).toBeTruthy();
    });

    it('Sheet keeps the header with the selected angle and swaps only the picture', () => {
        render(card());
        fireEvent.click(screen.getByRole('button', { name: 'Sheet' }));
        expect(screen.getByAltText('H drawing sheet')).toBeTruthy();
        expect(screen.getByRole('status').textContent).toContain('22°');
        expect(screen.getByRole('button', { name: 'Next angle' })).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Map' }));
        expect(screen.queryByAltText('H drawing sheet')).toBeNull();
        expect(viewBox()).toBeTruthy();
    });

    it('picking another angle while the sheet is shown brings the edge map back', () => {
        const { rerender } = render(card());
        fireEvent.click(screen.getByRole('button', { name: 'Sheet' }));
        expect(screen.getByAltText('H drawing sheet')).toBeTruthy();
        rerender(card({ activeRow: rows[1] }));
        expect(screen.queryByAltText('H drawing sheet')).toBeNull();
        expect(screen.getByRole('img', { name: /30°/ })).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Sheet' })).toBeTruthy();
    });

    it('print sends what is on screen: the sheet in Sheet mode, the map otherwise', () => {
        const onPrint = vi.fn();
        const onPrintSourceChange = vi.fn();
        render(
            <DrawingViewerCard
                src={null}
                styles={{}}
                onPrint={onPrint}
                onZoom={vi.fn()}
                onPrintSourceChange={onPrintSourceChange}
                interactive={{ sheet, holdName: 'H', activeRow: rows[0], holdRows: rows, coverImage: 'data:image/png;base64,AA==', onStepRow: vi.fn() }}
            />,
        );
        fireEvent.click(screen.getByRole('button', { name: 'Print drawing' }));
        expect(onPrint.mock.calls.at(-1)[0]).toMatch(/^data:image\/svg\+xml/);
        expect(onPrintSourceChange.mock.calls.at(-1)[0]).toBe(onPrint.mock.calls.at(-1)[0]);
        fireEvent.click(screen.getByRole('button', { name: 'Sheet' }));
        fireEvent.click(screen.getByRole('button', { name: 'Print drawing' }));
        expect(onPrint.mock.calls.at(-1)[0]).toBe('data:image/png;base64,AA==');
        expect(onPrintSourceChange.mock.calls.at(-1)[0]).toBe('data:image/png;base64,AA==');
        fireEvent.click(screen.getByRole('button', { name: 'Map' }));
        fireEvent.click(screen.getByRole('button', { name: 'Print drawing' }));
        expect(onPrint.mock.calls.at(-1)[0]).toMatch(/^data:image\/svg\+xml/);
    });
});
