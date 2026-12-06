// "+" on a new hold asks for its angles and how to make the drawing (owner request 06.12.2026).
import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, within } from '@testing-library/react';

vi.mock('react-hot-toast', () => ({ default: Object.assign(vi.fn(), { error: vi.fn(), success: vi.fn() }), Toaster: () => null }));
import toast from 'react-hot-toast';
import { AdminPage } from './AdminPage.jsx';

const data = { version: 2, holds: [{ id: 'h-old', name: 'Amon' }], angles: [] };

function setup({ ai = false } = {}) {
    globalThis.fetch = vi.fn(async (url) => {
        if (String(url).startsWith('/api/ai')) {
            return new Response(JSON.stringify({ configured: ai, enabled: ai, last4: ai ? 'WXYZ' : null, model: 'claude-haiku-5-5' }), { status: 200 });
        }
        return new Response(JSON.stringify({ rows: [] }), { status: 200 });
    });
    render(<AdminPage data={data} setData={vi.fn()} serverRevision={1} onCatalogSaved={vi.fn()} onExit={vi.fn()} onLogout={vi.fn()} currentUser="Artsi" lastModifiedMs={0} />);
    const name = screen.getAllByPlaceholderText(/new/i)[0];
    fireEvent.change(name, { target: { value: 'Vulcano' } });
    fireEvent.click(screen.getByRole('button', { name: '+' }));
    return screen.findByRole('dialog', { name: 'New hold Vulcano' });
}

describe('new hold: how to make the drawing', () => {
    beforeEach(() => vi.clearAllMocks());

    it('opens right after +, drawing waits for the angles', async () => {
        const dialog = await setup();
        const w = within(dialog);
        expect(w.getByRole('button', { name: 'Upload a picture (manual)' }).disabled).toBe(false);
        expect(w.getByRole('button', { name: 'Draw it in the editor' }).disabled).toBe(true);

        fireEvent.change(w.getByLabelText('MAIN angle'), { target: { value: '36,2' } });
        fireEvent.click(w.getByRole('button', { name: 'Add MAIN angle' }));
        fireEvent.change(w.getByLabelText('STEFAN angle'), { target: { value: '18.4' } });
        fireEvent.click(w.getByRole('button', { name: 'Add STEFAN angle' }));
        expect(w.getByText('36,2°')).toBeTruthy();
        expect(w.getByText('18,4°')).toBeTruthy();

        fireEvent.change(w.getByLabelText('MAIN angle'), { target: { value: '120' } });
        fireEvent.click(w.getByRole('button', { name: 'Add MAIN angle' }));
        expect(w.getByText('0 to 90 only.')).toBeTruthy();

        fireEvent.click(w.getByRole('button', { name: 'Draw it in the editor' }));
        const editor = await screen.findByRole('dialog', { name: 'Drawing editor: Vulcano' });
        expect(screen.queryByRole('dialog', { name: 'New hold Vulcano' })).toBe(null);
        // the angles typed in the window are the editor's chips
        fireEvent.click(within(editor).getByRole('button', { name: '1 Parts' }));
    });

    it('without a key the AI option says what is missing', async () => {
        const dialog = await setup({ ai: false });
        const w = within(dialog);
        fireEvent.change(w.getByLabelText('MAIN angle'), { target: { value: '24' } });
        fireEvent.click(w.getByRole('button', { name: 'Add MAIN angle' }));
        const ai = await w.findByRole('button', { name: 'From photo (AI): key needed' });
        fireEvent.click(ai);
        expect(toast.error).toHaveBeenCalledWith('Add your Anthropic API key first: SETTINGS → AI DRAFTS.');
    });

    it('with a key the AI option is ready', async () => {
        const dialog = await setup({ ai: true });
        await waitFor(() => expect(within(dialog).getByRole('button', { name: 'From photo (AI)' })).toBeTruthy());
    });

    it('a name that exists selects that hold instead of a duplicate', async () => {
        globalThis.fetch = vi.fn(async () => new Response('{}', { status: 200 }));
        render(<AdminPage data={data} setData={vi.fn()} serverRevision={1} onCatalogSaved={vi.fn()} onExit={vi.fn()} onLogout={vi.fn()} currentUser="Artsi" lastModifiedMs={0} />);
        fireEvent.change(screen.getAllByPlaceholderText(/new/i)[0], { target: { value: 'amon' } });
        fireEvent.click(screen.getByRole('button', { name: '+' }));
        expect(toast.error).toHaveBeenCalledWith('"Amon" already exists.');
        expect(screen.queryByRole('dialog')).toBe(null);
    });
});
