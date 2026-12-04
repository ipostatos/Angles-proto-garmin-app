import { describe, it, expect, vi, afterEach, beforeEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';

vi.mock('../../storage/watch.js', () => ({
    listStations: vi.fn(),
    claimWatch: vi.fn(),
    claimInfo: vi.fn(),
}));
import { listStations, claimWatch, claimInfo } from '../../storage/watch.js';
import { peekPendingClaim, savePendingClaim } from './pendingClaim.js';
import { PairWatchPage } from './PairWatchPage.jsx';
import { theme } from '../../styles/theme.js';

const CLAIM = 'AbCdEfGhIjKlMnOpQrSt_-';
const styles = { btnPrimary: {}, btnGhost: {} };

afterEach(() => { cleanup(); vi.resetAllMocks(); sessionStorage.clear(); });
beforeEach(() => { claimInfo.mockResolvedValue({ code: '123456' }); });

const err = (status, message) => Object.assign(new Error(message), { status });

describe('PairWatchPage', () => {
    it('preselects the only station', async () => {
        listStations.mockResolvedValue([{ id: 3, name: 'Saw 1' }]);
        render(<PairWatchPage claim={CLAIM} styles={styles} onDone={() => {}} />);
        const select = await screen.findByLabelText('Station');
        expect(select.value).toBe('3');
    });

    it('with no stations, "New station" is preselected and follows the watch name', async () => {
        listStations.mockResolvedValue([]);
        render(<PairWatchPage claim={CLAIM} styles={styles} onDone={() => {}} />);
        const select = await screen.findByLabelText('Station');
        expect(select.value).toBe('new');
        fireEvent.change(screen.getByLabelText('Name of the watch'), { target: { value: 'Tomek' } });
        expect(screen.getByLabelText('New station name').value).toBe('Tomek');
    });

    it('ADD sends once, disabled while pending, then shows the station', async () => {
        listStations.mockResolvedValue([{ id: 3, name: 'Saw 1' }]);
        let resolve;
        claimWatch.mockReturnValue(new Promise((r) => { resolve = r; }));
        render(<PairWatchPage claim={CLAIM} styles={styles} onDone={() => {}} />);
        await screen.findByLabelText('Station');
        fireEvent.change(screen.getByLabelText('Name of the watch'), { target: { value: 'Instinct' } });
        const add = screen.getByRole('button', { name: 'ADD' });
        fireEvent.click(add);
        fireEvent.click(add);
        expect(claimWatch).toHaveBeenCalledTimes(1);
        expect(claimWatch).toHaveBeenCalledWith(CLAIM, { station: 3 }, 'Instinct');
        expect(add.disabled).toBe(true);
        resolve({ ok: true, station: { id: 3, name: 'Saw 1' } });
        expect(await screen.findByText('Watch added to Saw 1')).toBeTruthy();
    });

    it('new station is sent by name', async () => {
        listStations.mockResolvedValue([]);
        claimWatch.mockResolvedValue({ ok: true, station: { id: 9, name: 'Tomek' } });
        render(<PairWatchPage claim={CLAIM} styles={styles} onDone={() => {}} />);
        await screen.findByLabelText('Station');
        fireEvent.change(screen.getByLabelText('New station name'), { target: { value: 'Tomek' } });
        fireEvent.click(screen.getByRole('button', { name: 'ADD' }));
        await waitFor(() => expect(claimWatch).toHaveBeenCalledWith(CLAIM, { newStation: 'Tomek' }, ''));
    });

    it('a dead QR shows the plain message', async () => {
        listStations.mockResolvedValue([{ id: 3, name: 'Saw 1' }]);
        claimWatch.mockRejectedValue(err(404, 'server text'));
        render(<PairWatchPage claim={CLAIM} styles={styles} onDone={() => {}} />);
        await screen.findByLabelText('Station');
        fireEvent.click(screen.getByRole('button', { name: 'ADD' }));
        expect(await screen.findByText('This QR code is no longer valid. Press START on the watch and scan again.')).toBeTruthy();
    });

    it('a name clash shows the server message', async () => {
        listStations.mockResolvedValue([]);
        claimWatch.mockRejectedValue(err(409, 'A station with this name already exists.'));
        render(<PairWatchPage claim={CLAIM} styles={styles} onDone={() => {}} />);
        await screen.findByLabelText('Station');
        fireEvent.change(screen.getByLabelText('New station name'), { target: { value: 'Saw 1' } });
        fireEvent.click(screen.getByRole('button', { name: 'ADD' }));
        expect(await screen.findByText('A station with this name already exists.')).toBeTruthy();
        expect(screen.getByRole("button", { name: "ADD" }).disabled).toBe(false);
    });

    it('shows the code to compare with the watch', async () => {
        listStations.mockResolvedValue([{ id: 3, name: 'Saw 1' }]);
        render(<PairWatchPage claim={CLAIM} styles={styles} onDone={() => {}} />);
        expect(await screen.findByText('123 456')).toBeTruthy();
        expect(screen.getByText(/Check that the watch shows/)).toBeTruthy();
    });

    it('a dead QR on open: message, no form, Back, claim forgotten', async () => {
        savePendingClaim(CLAIM);
        listStations.mockResolvedValue([{ id: 3, name: 'Saw 1' }]);
        claimInfo.mockRejectedValue(Object.assign(new Error('x'), { status: 404, code: 'no_claim' }));
        const onDone = vi.fn();
        render(<PairWatchPage claim={CLAIM} styles={styles} onDone={onDone} />);
        expect(await screen.findByText('This QR code is no longer valid. Press START on the watch and scan again.')).toBeTruthy();
        expect(screen.queryByRole('button', { name: 'ADD' })).toBeNull();
        expect(peekPendingClaim()).toBeNull();
        fireEvent.click(screen.getByRole('button', { name: 'Back' }));
        expect(onDone).toHaveBeenCalled();
    });

    it('a QR that dies before ADD: message, Back, claim forgotten', async () => {
        savePendingClaim(CLAIM);
        listStations.mockResolvedValue([{ id: 3, name: 'Saw 1' }]);
        claimWatch.mockRejectedValue(Object.assign(new Error('x'), { status: 404, code: 'no_claim' }));
        render(<PairWatchPage claim={CLAIM} styles={styles} onDone={() => {}} />);
        await screen.findByText('123 456');
        fireEvent.click(screen.getByRole('button', { name: 'ADD' }));
        expect(await screen.findByRole('button', { name: 'Back' })).toBeTruthy();
        expect(peekPendingClaim()).toBeNull();
    });

    it('uses the app font and fills the screen without a page scrollbar', async () => {
        listStations.mockResolvedValue([]);
        const { container } = render(<PairWatchPage claim={CLAIM} styles={styles} onDone={() => {}} />);
        const root = container.firstChild;
        expect(root.style.fontFamily.replace(/"/g, "'")).toBe(theme.fonts.sans);
        expect(root.style.position).toBe('fixed');
        await screen.findByLabelText('Station');
    });

    it('without a claim asks to scan again', () => {
        listStations.mockResolvedValue([]);
        render(<PairWatchPage claim={null} styles={styles} onDone={() => {}} />);
        expect(screen.getByText('Scan the QR code on the watch again.')).toBeTruthy();
    });

    it('Done calls onDone', async () => {
        listStations.mockResolvedValue([{ id: 3, name: 'Saw 1' }]);
        claimWatch.mockResolvedValue({ ok: true, station: { id: 3, name: 'Saw 1' } });
        const onDone = vi.fn();
        render(<PairWatchPage claim={CLAIM} styles={styles} onDone={onDone} />);
        await screen.findByLabelText('Station');
        fireEvent.click(screen.getByRole('button', { name: 'ADD' }));
        fireEvent.click(await screen.findByRole('button', { name: 'Done' }));
        expect(onDone).toHaveBeenCalled();
    });
});
