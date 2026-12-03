import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, fireEvent } from '@testing-library/react';

vi.mock('react-hot-toast', () => {
    const toast = Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() });
    return { default: toast, toast };
});
import toast from 'react-hot-toast';
import { AdminAngleRow } from './AdminPage.jsx';

function setup(value = 30) {
    const onUpdate = vi.fn();
    const { container } = render(
        <AdminAngleRow
            angle={{ id: 'a1', holdId: 'h1', value, saw: 'stefan' }}
            onUpdate={onUpdate}
            onRemove={() => {}}
            onUpload={() => {}}
            onRemoveImage={() => {}}
            onZoomImage={() => {}}
            styles={{}}
        />,
    );
    const input = container.querySelector('input');
    const type = (text) => {
        fireEvent.change(input, { target: { value: text } });
        fireEvent.blur(input);
    };
    return { onUpdate, input, type };
}

describe('AdminAngleRow: typed angle', () => {
    beforeEach(() => vi.clearAllMocks());

    it('saves a valid angle, comma as decimal separator', () => {
        const { onUpdate, input, type } = setup();
        type('62,5');
        expect(onUpdate).toHaveBeenCalledWith({ value: 62.5 });
        expect(input.value).toBe('62.5');
        expect(toast.error).not.toHaveBeenCalled();
    });

    it('120 is not saved: old value kept and a message shown (no silent 90)', () => {
        const { onUpdate, input, type } = setup(30);
        type('120');
        expect(onUpdate).not.toHaveBeenCalled();
        expect(input.value).toBe('30');
        expect(toast.error).toHaveBeenCalledTimes(1);
        expect(toast.error.mock.calls[0][0]).toContain('from 0° to 90°');
    });

    it('a negative angle is not saved', () => {
        const { onUpdate, type } = setup(30);
        type('-5');
        expect(onUpdate).not.toHaveBeenCalled();
        expect(toast.error).toHaveBeenCalledTimes(1);
    });

    it('text is not saved and says it is not a number', () => {
        const { onUpdate, type } = setup(30);
        type('abc');
        expect(onUpdate).not.toHaveBeenCalled();
        expect(toast.error.mock.calls[0][0]).toContain('is not a number');
    });

    it('an empty field just restores the old value without a message', () => {
        const { onUpdate, input, type } = setup(30);
        type('   ');
        expect(onUpdate).not.toHaveBeenCalled();
        expect(input.value).toBe('30');
        expect(toast.error).not.toHaveBeenCalled();
    });
});
