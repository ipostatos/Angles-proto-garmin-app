import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../../utils/image.js', () => ({ compressImageFile: vi.fn(async () => 'data:image/jpeg;base64,AAAA') }));
vi.mock('../../storage/ai.js', () => ({ draftFromPhoto: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: { error: vi.fn(), success: vi.fn() } }));

import { AiPhotoButton } from './AiPhotoButton.jsx';
import { draftFromPhoto } from '../../storage/ai.js';
import { compressImageFile } from '../../utils/image.js';
import toast from 'react-hot-toast';

const rows = [{ value: 36.2, saw: 'main' }, { value: 18.4, saw: 'stefan' }];
const styles = { btnSmallGhost: {} };

function pickFile(container) {
    const input = container.querySelector('input[type=file]');
    fireEvent.change(input, { target: { files: [new File(['x'], 'sketch.jpg', { type: 'image/jpeg' })] } });
}

describe('From photo (AI)', () => {
    beforeEach(() => vi.clearAllMocks());

    it('sends the photo with the hold catalog and opens the draft', async () => {
        draftFromPhoto.mockResolvedValue({
            parts: [{ points: [{ x: 0, y: 700 }, { x: 300, y: 0 }, { x: 600, y: 700 }] }],
            labels: [{ angle: 's18.4', od: false, edges: [{ part: 0, edge: 0 }] }],
        });
        const onDraft = vi.fn();
        const { container } = render(<AiPhotoButton hold={{ id: 'h', name: 'Sample' }} rows={rows} styles={styles} onDraft={onDraft} />);
        pickFile(container);
        await waitFor(() => expect(onDraft).toHaveBeenCalledTimes(1));
        expect(compressImageFile.mock.calls[0][1]).toBe(1568);
        expect(draftFromPhoto).toHaveBeenCalledWith({
            title: 'Sample', image: 'data:image/jpeg;base64,AAAA',
            chips: [{ id: 'm36.2', v: 36.2, s: false }, { id: 's18.4', v: 18.4, s: true }],
        });
        const state = onDraft.mock.calls[0][0];
        expect(state.parts).toHaveLength(1);
        expect(state.labels[0]).toMatchObject({ v: 18.4, s: true, edges: ['0:0'] });
    });

    it('without catalog angles it asks to add them, no photo is sent', () => {
        render(<AiPhotoButton hold={{ id: 'h', name: 'Sample' }} rows={[]} styles={styles} onDraft={vi.fn()} />);
        fireEvent.click(screen.getByRole('button', { name: 'From photo (AI)' }));
        expect(toast.error).toHaveBeenCalled();
        expect(draftFromPhoto).not.toHaveBeenCalled();
    });

    it('a server error is shown, the editor does not open', async () => {
        draftFromPhoto.mockRejectedValue(new Error('Anthropic did not accept the API key.'));
        const onDraft = vi.fn();
        const { container } = render(<AiPhotoButton hold={{ id: 'h', name: 'Sample' }} rows={rows} styles={styles} onDraft={onDraft} />);
        pickFile(container);
        await waitFor(() => expect(toast.error).toHaveBeenCalledWith('Anthropic did not accept the API key.'));
        expect(onDraft).not.toHaveBeenCalled();
    });
});
