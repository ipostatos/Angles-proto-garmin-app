import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';
import { validEdgeDrawing } from '../../domain/edgeDrawing.js';
import { validSheetSpec } from '../../domain/sheet/editorModel.js';

vi.mock('./sheetRaster.js', async (orig) => ({
    ...(await orig()),
    sheetFontDataUrl: vi.fn(async () => null),
    sheetPng: vi.fn(async () => 'data:image/png;base64,AAAA'),
}));
vi.mock('../../utils/storedImages.js', () => ({ storeImage: vi.fn(async () => '/api/images?p=img/abc.png') }));
vi.mock('react-hot-toast', () => ({ default: { error: vi.fn(), success: vi.fn() } }));

import { SheetEditor } from './SheetEditor.jsx';

const styles = { btnSmallGhost: {}, btnPrimary: {} };
// Made-up hold with three catalog angles.
const rows = [{ value: 36.2, saw: 'main' }, { value: 24, saw: 'main' }, { value: 18.4, saw: 'stefan' }];

function setup(hold = { id: 'h1', name: 'Sample' }) {
    const onSave = vi.fn();
    render(<SheetEditor hold={hold} rows={rows} styles={styles} onSave={onSave} onClose={vi.fn()} />);
    const canvas = () => screen.getByTestId('sheet-canvas');
    // 1 screen px = 1 sheet unit
    const sized = () => { canvas().getBoundingClientRect = () => ({ left: 0, top: 0, width: 2000, height: 1414, right: 2000, bottom: 1414 }); };
    sized();
    const tap = (x, y) => {
        sized();
        fireEvent.pointerDown(canvas(), { clientX: x, clientY: y, pointerId: 1 });
        fireEvent.pointerUp(canvas(), { clientX: x, clientY: y, pointerId: 1 });
    };
    return { onSave, tap };
}

describe('SheetEditor', () => {
    beforeEach(() => vi.clearAllMocks());

    it('draw a triangle, put every catalog angle on it, save the sheet', async () => {
        const { onSave, tap } = setup();
        tap(400, 700); tap(800, 300); tap(1200, 700);
        expect(screen.getByText(/3 corners/)).toBeTruthy();
        tap(402, 698);                                   // first corner closes the part
        fireEvent.click(screen.getByRole('button', { name: '2 Angles' }));

        tap(600, 500);                                   // left slope
        fireEvent.click(screen.getByRole('button', { name: '18,4 S' }));
        tap(1000, 500);                                  // right slope
        fireEvent.click(screen.getByRole('button', { name: '24' }));
        tap(800, 700);                                   // base
        fireEvent.click(screen.getByRole('button', { name: '36,2' }));

        fireEvent.click(screen.getByRole('button', { name: '3 Sheet' }));
        const use = await screen.findByRole('button', { name: 'Use this drawing' });
        await waitFor(() => expect(screen.getByAltText('Sample sheet')).toBeTruthy());
        expect(use.disabled).toBe(false);
        fireEvent.click(use);
        await waitFor(() => expect(onSave).toHaveBeenCalledTimes(1));
        const saved = onSave.mock.calls[0][0];
        expect(saved.coverImage).toBe('/api/images?p=img/abc.png');
        expect(validEdgeDrawing(saved.edgeDrawing)).toBe(true);
        expect(saved.edgeDrawing.labels.map(l => [l.value, l.mode]).sort()).toEqual([[18.4, 'stefan'], [24, 'main'], [36.2, 'main']]);
        expect(validSheetSpec(saved.sheetSpec)).toBe(true);
    });

    it('cannot save while a catalog angle is missing from the drawing', async () => {
        const { tap } = setup();
        tap(400, 700); tap(800, 300); tap(1200, 700); tap(400, 700);
        fireEvent.click(screen.getByRole('button', { name: '2 Angles' }));
        tap(600, 500);
        fireEvent.click(screen.getByRole('button', { name: '18,4 S' }));
        fireEvent.click(screen.getByRole('button', { name: '3 Sheet' }));
        expect(await screen.findByText('Not on the drawing yet: 36.2°, 24°')).toBeTruthy();
        expect(screen.getByRole('button', { name: 'Use this drawing' }).disabled).toBe(true);
    });

    it('undo takes back the last corner, then the last part', () => {
        const { tap } = setup();
        tap(400, 700); tap(800, 300);
        expect(screen.getByText(/2 corners/)).toBeTruthy();
        fireEvent.click(screen.getByRole('button', { name: 'Undo' }));
        expect(screen.getByText(/1 corners/)).toBeTruthy();
    });

    it('opens a saved drawing for editing', () => {
        const sheetSpec = {
            version: 1,
            parts: [[[400, 700], [800, 300], [1200, 700]]],
            labels: [{ v: 18.4, s: true, at: [500, 400], to: [[600, 500]] }],
        };
        setup({ id: 'h1', name: 'Sample', sheetSpec });
        expect(screen.getByText('18,4° (S)')).toBeTruthy();
    });
});
