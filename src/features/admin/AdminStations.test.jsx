import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, fireEvent, cleanup } from '@testing-library/react';

vi.mock('../../storage/watch.js', () => ({
    listStationsAdmin: vi.fn(),
    openPairing: vi.fn(),
    approveWatch: vi.fn(),
    createStation: vi.fn(),
    deleteStation: vi.fn(),
    moveWatch: vi.fn(),
}));
import { listStationsAdmin, openPairing } from '../../storage/watch.js';
import { AdminStations } from './AdminStations.jsx';

const styles = { btnPrimary: {}, btnGhost: {} };
afterEach(() => { cleanup(); vi.resetAllMocks(); });

describe('AdminStations: pairing window', () => {
    it('OPEN PAIRING opens the window and shows the countdown', async () => {
        const until = Date.now() + 10 * 60 * 1000;
        const list = { stations: [{ id: 1, name: 'Saw 1', count: 0, watches: [] }] };
        // the server reports the new window on the reload after OPEN
        listStationsAdmin.mockResolvedValueOnce({ ...list, pairingOpenUntil: 0 }).mockResolvedValue({ ...list, pairingOpenUntil: until });
        openPairing.mockResolvedValue({ ok: true, until });
        render(<AdminStations styles={styles} />);
        fireEvent.click(await screen.findByRole('button', { name: 'OPEN PAIRING (10 MIN)' }));
        expect(openPairing).toHaveBeenCalledTimes(1);
        expect(await screen.findByText(/^PAIRING OPEN · \d+:\d\d$/)).toBeTruthy();
    });

    it('shows the open window after a reload', async () => {
        listStationsAdmin.mockResolvedValue({ stations: [], pairingOpenUntil: Date.now() + 5 * 60 * 1000 });
        render(<AdminStations styles={styles} />);
        expect(await screen.findByText(/^PAIRING OPEN · [45]:\d\d$/)).toBeTruthy();
    });
});
