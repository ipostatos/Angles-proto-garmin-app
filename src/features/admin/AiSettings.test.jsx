import React from 'react';
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor } from '@testing-library/react';

vi.mock('../../storage/ai.js', () => ({
    getAiStatus: vi.fn(), saveAiKey: vi.fn(async () => ({ ok: true })), forgetAiKey: vi.fn(async () => ({ ok: true })), setAiEnabled: vi.fn(async () => ({ ok: true })),
}));
vi.mock('react-hot-toast', () => ({ default: { error: vi.fn(), success: vi.fn() } }));

import { AiSettings } from './AiSettings.jsx';
import { getAiStatus, saveAiKey, setAiEnabled } from '../../storage/ai.js';

const Section = ({ title, text, children }) => <section><h2>{title}</h2><p>{text}</p>{children}</section>;
const styles = { btnPrimary: {}, btnSmallGhost: {} };

describe('SETTINGS → AI DRAFTS', () => {
    beforeEach(() => vi.clearAllMocks());

    it('saves a key with the admin password; the key field is cleared', async () => {
        getAiStatus.mockResolvedValue({ configured: false, enabled: false, model: 'claude-haiku-5-5' });
        render(<AiSettings styles={styles} inputStyle={{}} Section={Section} />);
        const key = await screen.findByLabelText('Anthropic API key');
        fireEvent.change(key, { target: { value: 'typed-key' } });
        fireEvent.change(screen.getByLabelText('Your admin password'), { target: { value: 'typed-password' } });
        fireEvent.click(screen.getByRole('button', { name: 'SAVE KEY' }));
        await waitFor(() => expect(saveAiKey).toHaveBeenCalledWith('typed-key', 'typed-password'));
        await waitFor(() => expect(key.value).toBe(''));
    });

    it('shows only the last 4 characters and the fixed model; the switch turns AI off', async () => {
        getAiStatus.mockResolvedValue({ configured: true, last4: 'WXYZ', enabled: true, model: 'claude-haiku-5-5' });
        render(<AiSettings styles={styles} inputStyle={{}} Section={Section} />);
        expect(await screen.findByText('…WXYZ')).toBeTruthy();
        expect(screen.getByText(/claude-haiku-5-5/)).toBeTruthy();
        fireEvent.click(screen.getByRole('checkbox'));
        await waitFor(() => expect(setAiEnabled).toHaveBeenCalledWith(false));
    });
});
