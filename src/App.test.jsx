import { describe, it, expect, vi, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup, fireEvent, act } from '@testing-library/react';

// Map-backed localStorage stub so device-local reads/writes are deterministic.
const lsStore = new Map();
vi.stubGlobal('localStorage', {
    getItem: (k) => (lsStore.has(k) ? lsStore.get(k) : null),
    setItem: (k, v) => lsStore.set(k, String(v)),
    removeItem: (k) => lsStore.delete(k),
    clear: () => lsStore.clear(),
    get length() { return lsStore.size; },
    key: (i) => [...lsStore.keys()][i] ?? null,
});

import App from './App.jsx';
import { LS_WORK_PROGRESS_KEY } from './storage/workProgress.js';

const sampleBody = {
    data: {
        version: 2,
        holds: [{ id: 'h1', name: 'Austin' }],
        angles: [{ id: 'a1', holdId: 'h1', value: 30, saw: 'main' }],
    },
    revision: 2,
};

function okFetch(body) {
    return vi.fn(() => Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve(body) }));
}

/**
 * Routes the four same-origin endpoints App touches so auth + catalog can be
 * driven independently. `sessionUser` controls who /api/session reports;
 * `loginOk` controls whether /api/login succeeds (else 401).
 */
function makeApiRouter({ stateBody = sampleBody, sessionUser = null, latestChange = null, loginOk = true, saveOk = true, saveStatus = 200, saveBody = null, historyRows = [] } = {}) {
    return vi.fn((url, init = {}) => {
        const method = init.method || 'GET';
        const json = (body, ok = true, status = 200) =>
            Promise.resolve({ ok, status, json: () => Promise.resolve(body) });
        if (url === '/api/session') return json({ username: sessionUser, latestChange });
        if (url === '/api/login') {
            if (!loginOk) return json({ error: 'Invalid credentials' }, false, 401);
            const { username } = JSON.parse(init.body || '{}');
            return json({ username });
        }
        if (url === '/api/logout') return json({ ok: true });
        if (url === '/api/state' && method === 'GET') return json(stateBody);
        if (url === '/api/state' && method === 'PUT') {
            if (!saveOk) {
                return json(saveBody || { error: 'stale_revision', currentRevision: 3 }, false, saveStatus);
            }
            const parsed = JSON.parse(init.body || '{}');
            return json(saveBody || { data: parsed.data, revision: 3, changes: 1 });
        }
        if (String(url).startsWith('/api/history') && method === 'GET') return json({ rows: historyRows });
        if (url === '/api/watch?a=stations') return json({ stations: [{ id: 3, name: 'Saw 1' }] });
        return Promise.reject(new Error(`unexpected fetch: ${method} ${url}`));
    });
}

// jsdom dispatches hashchange on assignment, but force it so route updates are
// deterministic regardless of timing.
function flushHash() {
    act(() => { window.dispatchEvent(new Event('hashchange')); });
}

afterEach(() => {
    cleanup();
    lsStore.clear();
    vi.restoreAllMocks();
    window.location.hash = '';
});

describe('hold search', () => {
    const family = {
        data: {
            version: 2,
            holds: [
                { id: 'h1', name: 'Parapetto 60' }, { id: 'h2', name: 'Parapetto 70' },
                { id: 'h3', name: 'Parapetto 80' }, { id: 'h4', name: 'Austin' },
            ],
            angles: [],
        },
        revision: 2,
    };

    it('keeps the search after ticking a hold, so a family can be ticked in a row', async () => {
        globalThis.fetch = makeApiRouter({ stateBody: family });
        render(<App />);
        const search = await screen.findByPlaceholderText('Search...');
        fireEvent.change(search, { target: { value: 'Parap' } });
        expect(screen.queryByText('Austin')).toBeNull();
        fireEvent.click(screen.getByText('Parapetto 60'));
        expect(search.value).toBe('Parap');
        fireEvent.click(screen.getByText('Parapetto 70'));
        expect(search.value).toBe('Parap');
        expect(screen.queryByText('Austin')).toBeNull();
    });

    it('the clear button empties the search and shows every hold', async () => {
        globalThis.fetch = makeApiRouter({ stateBody: family });
        render(<App />);
        const search = await screen.findByPlaceholderText('Search...');
        expect(screen.queryByRole('button', { name: 'Clear search' })).toBeNull();
        fireEvent.change(search, { target: { value: 'Parap' } });
        fireEvent.click(screen.getByRole('button', { name: 'Clear search' }));
        expect(search.value).toBe('');
        expect(screen.getByText('Austin')).toBeTruthy();
    });
});

describe('interactive CAD edge blueprint', () => {
    const edgeDrawing = {
        version: 1,
        parts: [
            [0, 0, 100, 0, 100, 80, 0, 80],
            [600, 0, 720, 0, 720, 160, 600, 160],
        ],
        edges: [
            [0, 0, 100, 0],
            [600, 80, 720, 80],
            [600, 160, 720, 160],
            [0, 80, 100, 80],
        ],
        labels: [
            { mode: 'main', value: 22, at: [10, 20], targets: [[0, 30, 20, 30, 0]] },
            { mode: 'reverse', value: 12.5, at: [10, 105], targets: [[3, 30, 105, 30, 80]] },
            { mode: 'stefan', value: 22, at: [610, 40], targets: [[1, 615, 40, 635, 80], [2, 615, 40, 635, 160]] },
        ],
    };

    const stateBody = {
        revision: 1,
        data: {
            version: 2,
            holds: [{ id: 'h1', name: 'Test hold', edgeDrawing }],
            angles: [
                { id: 'a_main', holdId: 'h1', saw: 'main', value: 22 },
                { id: 'a_od', holdId: 'h1', saw: 'main', value: 12.5 },
                { id: 'a_stefan', holdId: 'h1', saw: 'stefan', value: 22 },
            ],
        },
    };

    it('highlights edges bidirectionally, surfaces REVERSE (OD), steps angles, toggles Focus, and clears on deselect', async () => {
        globalThis.fetch = makeApiRouter({ stateBody });
        render(<App />);
        const hold = await screen.findByText('Test hold');
        fireEvent.click(hold);

        // Reverse cut OD badge appears directly on the table row
        expect(screen.getByText('OD')).toBeTruthy();

        // Click STEFAN row -> highlights 2 edges; drawing 22°, setting 90-22 = 68 folded back to 22°
        // MAIN has a 22° row too; the STEFAN table comes after the MAIN table
        fireEvent.click(screen.getAllByRole('button', { name: /22°\s*Test hold/ }).at(-1));
        const svgEl = screen.getByRole('img', { name: /^STEFAN 22°/ });
        const fullBox = svgEl.getAttribute('viewBox');

        // Focus mode zooms the viewBox onto the active cut's region
        fireEvent.click(screen.getByRole('button', { name: 'Focus' }));
        expect(svgEl.getAttribute('viewBox')).not.toBe(fullBox);
        fireEvent.click(screen.getByRole('button', { name: 'Full' }));
        expect(svgEl.getAttribute('viewBox')).toBe(fullBox);

        // Bidirectional: click the reverse-cut edge directly on the CAD blueprint
        fireEvent.click(screen.getByRole('button', { name: /Select MAIN 12\.5°/ }));
        expect(screen.getByText('REVERSE (OD) · FLIP')).toBeTruthy();

        // Next angle button cycles through the hold's angles
        fireEvent.click(screen.getByRole('button', { name: 'Next angle' }));
        expect(screen.getByRole('img', { name: /STEFAN 22°|MAIN 22°/ })).toBeTruthy();

        // Deselect hold clears the interactive blueprint
        fireEvent.click(hold);
        expect(screen.queryByRole('img', { name: /Test hold|Drawing/ })).toBeNull();
    });
});

describe('App initial catalog load (Phase 2B read integration)', () => {
    it('shows a loading state before data arrives', () => {
        globalThis.fetch = vi.fn(() => new Promise(() => {})); // never resolves
        render(<App />);
        expect(screen.getByText(/loading/i)).toBeTruthy();
    });

    it('shows a no-connection state when the load fails', async () => {
        globalThis.fetch = vi.fn(() => Promise.reject(new Error('offline')));
        render(<App />);
        await waitFor(() => expect(screen.getByText(/no connection/i)).toBeTruthy());
        expect(screen.getByRole('button', { name: /retry/i })).toBeTruthy();
    });

    it('renders the main UI after a successful load', async () => {
        globalThis.fetch = okFetch(sampleBody);
        render(<App />);
        await waitFor(() => expect(screen.getAllByText('MAIN').length).toBeGreaterThan(0));
        expect(screen.getAllByText('STEFAN').length).toBeGreaterThan(0);
        expect(screen.getByText('Austin')).toBeTruthy();
    });

    it('does not auto-save with PUT to /api/state after the initial load', async () => {
        const f = okFetch(sampleBody);
        globalThis.fetch = f;
        render(<App />);
        await waitFor(() => expect(screen.getAllByText('MAIN').length).toBeGreaterThan(0));
        const putCalls = f.mock.calls.filter(([, init]) => init && init.method === 'PUT');
        expect(putCalls).toHaveLength(0);
    });

    it('keeps device-local work progress (localStorage) available after load', async () => {
        localStorage.setItem(LS_WORK_PROGRESS_KEY, JSON.stringify({
            holds: ['h1'], checked: ['a1'], mode: 'all', savedAt: Date.now(),
        }));
        globalThis.fetch = okFetch(sampleBody);
        render(<App />);
        await waitFor(() => expect(screen.getAllByText('MAIN').length).toBeGreaterThan(0));
        expect(screen.getByText(/resume/i)).toBeTruthy();
    });
});

describe('App auth/session integration (Phase 2C)', () => {
    it('checks the session on startup via GET /api/session', async () => {
        const f = makeApiRouter({ sessionUser: null });
        globalThis.fetch = f;
        render(<App />);
        await waitFor(() => expect(screen.getByRole('button', { name: 'ADMIN' })).toBeTruthy());
        expect(f.mock.calls.some(([url]) => url === '/api/session')).toBe(true);
    });

    it('renders the public catalog without a login', async () => {
        globalThis.fetch = makeApiRouter({ sessionUser: null });
        render(<App />);
        await waitFor(() => expect(screen.getAllByText('MAIN').length).toBeGreaterThan(0));
        expect(screen.getByText('Austin')).toBeTruthy();
        // No admin surface for a public viewer.
        expect(screen.queryByText('EXPORT')).toBeNull();
    });

    it('shows the login form when an unauthenticated user opens admin', async () => {
        globalThis.fetch = makeApiRouter({ sessionUser: null });
        render(<App />);
        await waitFor(() => expect(screen.getByRole('button', { name: 'ADMIN' })).toBeTruthy());
        fireEvent.click(screen.getByRole('button', { name: 'ADMIN' }));
        expect(screen.getByPlaceholderText('Username')).toBeTruthy();
        expect(screen.getByPlaceholderText('Password')).toBeTruthy();
        // No admin surface until credentials are accepted.
        expect(screen.queryByText('EXPORT')).toBeNull();
    });

    it('unlocks admin/editing after a valid login', async () => {
        globalThis.fetch = makeApiRouter({ sessionUser: null, loginOk: true });
        render(<App />);
        await waitFor(() => expect(screen.getByRole('button', { name: 'ADMIN' })).toBeTruthy());

        fireEvent.click(screen.getByRole('button', { name: 'ADMIN' }));
        fireEvent.change(screen.getByPlaceholderText('Username'), { target: { value: 'Tomek' } });
        fireEvent.change(screen.getByPlaceholderText('Password'), { target: { value: 'Tomek' } });
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
        });
        await waitFor(() => expect(window.location.hash).toBe('#/admin'));
        flushHash();
        await waitFor(() => expect(screen.getByText('EXPORT')).toBeTruthy());
        expect(screen.getByRole('button', { name: 'Sign out' })).toBeTruthy();
    });

    it('a scanned watch QR without a session asks to sign in, then opens ADD A WATCH', async () => {
        sessionStorage.setItem('angles_pending_claim', 'AbCdEfGhIjKlMnOpQrSt_-');
        window.location.hash = '#/pair';
        globalThis.fetch = makeApiRouter({ sessionUser: null, loginOk: true });
        render(<App />);
        await waitFor(() => expect(screen.getByPlaceholderText('Username')).toBeTruthy());
        expect(window.location.hash).toBe('#/pair');
        fireEvent.change(screen.getByPlaceholderText('Username'), { target: { value: 'Tomek' } });
        fireEvent.change(screen.getByPlaceholderText('Password'), { target: { value: 'Tomek' } });
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
        });
        flushHash();
        await waitFor(() => expect(screen.getByText('ADD A WATCH')).toBeTruthy());
        expect(window.location.hash).toBe('#/pair');
        sessionStorage.clear();
    });

    it('an admin with a session opens ADD A WATCH straight from the QR', async () => {
        sessionStorage.setItem('angles_pending_claim', 'AbCdEfGhIjKlMnOpQrSt_-');
        window.location.hash = '#/pair';
        globalThis.fetch = makeApiRouter({ sessionUser: 'Tomek' });
        render(<App />);
        await waitFor(() => expect(screen.getByText('ADD A WATCH')).toBeTruthy());
        expect(await screen.findByLabelText('Station')).toBeTruthy();
        sessionStorage.clear();
    });

    it('shows an error and stays locked on invalid credentials', async () => {
        globalThis.fetch = makeApiRouter({ sessionUser: null, loginOk: false });
        render(<App />);
        await waitFor(() => expect(screen.getByRole('button', { name: 'ADMIN' })).toBeTruthy());

        fireEvent.click(screen.getByRole('button', { name: 'ADMIN' }));
        fireEvent.change(screen.getByPlaceholderText('Username'), { target: { value: 'Tomek' } });
        fireEvent.change(screen.getByPlaceholderText('Password'), { target: { value: 'wrong' } });
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
        });
        await waitFor(() => expect(screen.getByText(/invalid username or password/i)).toBeTruthy());
        expect(screen.queryByText('EXPORT')).toBeNull();
    });

    it('locks admin/editing again after logout', async () => {
        globalThis.fetch = makeApiRouter({ sessionUser: 'Tomek' });
        render(<App />);
        await waitFor(() => expect(screen.getAllByText('MAIN').length).toBeGreaterThan(0));

        // Authenticated session → opening admin renders the editor.
        act(() => { window.location.hash = '#/admin'; });
        flushHash();
        await waitFor(() => expect(screen.getByText('EXPORT')).toBeTruthy());

        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Sign out' }));
        });
        await waitFor(() => expect(window.location.hash === '#/' || window.location.hash === '').toBe(true));
        flushHash();
        await waitFor(() => expect(screen.getByRole('button', { name: 'ADMIN' })).toBeTruthy());
        expect(screen.queryByText('EXPORT')).toBeNull();
    });

    it('never sends a PUT to /api/state during the auth flow', async () => {
        const f = makeApiRouter({ sessionUser: null, loginOk: true });
        globalThis.fetch = f;
        render(<App />);
        await waitFor(() => expect(screen.getByRole('button', { name: 'ADMIN' })).toBeTruthy());

        fireEvent.click(screen.getByRole('button', { name: 'ADMIN' }));
        fireEvent.change(screen.getByPlaceholderText('Username'), { target: { value: 'Tomek' } });
        fireEvent.change(screen.getByPlaceholderText('Password'), { target: { value: 'Tomek' } });
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));
        });
        await waitFor(() => expect(window.location.hash).toBe('#/admin'));
        const putCalls = f.mock.calls.filter(([, init]) => init && init.method === 'PUT');
        expect(putCalls).toHaveLength(0);
        expect(f.mock.calls.some(([url]) => url === '/api/login')).toBe(true);
    });
});

describe('App shared save integration (Phase 2D)', () => {
    it('saves admin edits with PUT /api/state using the loaded revision', async () => {
        const f = makeApiRouter({ sessionUser: 'Tomek' });
        globalThis.fetch = f;
        render(<App />);
        await waitFor(() => expect(screen.getAllByText('MAIN').length).toBeGreaterThan(0));

        act(() => { window.location.hash = '#/admin'; });
        flushHash();
        await waitFor(() => expect(screen.getByText('EXPORT')).toBeTruthy());

        fireEvent.change(screen.getByPlaceholderText('NEW'), { target: { value: 'Blade X' } });
        fireEvent.click(screen.getByRole('button', { name: '+' }));
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /save/i }));
        });

        await waitFor(() => {
            const putCalls = f.mock.calls.filter(([url, init]) => url === '/api/state' && init?.method === 'PUT');
            expect(putCalls).toHaveLength(1);
            const body = JSON.parse(putCalls[0][1].body);
            expect(body.revision).toBe(2);
            expect(body.data.holds.some((h) => h.name === 'Blade X')).toBe(true);
        });
        await waitFor(() => expect(screen.getByRole('button', { name: /^save$/i })).toBeTruthy());
    });

    it('keeps admin edits unsaved when the server reports a stale revision', async () => {
        const f = makeApiRouter({
            sessionUser: 'Tomek',
            saveOk: false,
            saveStatus: 409,
            saveBody: { error: 'stale_revision', message: 'Catalog changed', currentRevision: 3 },
        });
        globalThis.fetch = f;
        render(<App />);
        await waitFor(() => expect(screen.getAllByText('MAIN').length).toBeGreaterThan(0));

        act(() => { window.location.hash = '#/admin'; });
        flushHash();
        await waitFor(() => expect(screen.getByText('EXPORT')).toBeTruthy());

        fireEvent.change(screen.getByPlaceholderText('NEW'), { target: { value: 'Blade Y' } });
        fireEvent.click(screen.getByRole('button', { name: '+' }));
        // the new-hold window asks how to make the drawing; decide later
        fireEvent.click(await screen.findByRole('button', { name: 'Later' }));
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /save/i }));
        });

        await waitFor(() => expect(screen.getByRole('button', { name: /save \*/i })).toBeTruthy());
        // in the hold list and, now selected, in the HOLD panel
        expect(screen.getAllByText('Blade Y').length).toBeGreaterThan(0);
    });
});

describe('App history integration (Phase 3)', () => {
    it('loads and renders the authenticated admin history tab', async () => {
        const f = makeApiRouter({
            sessionUser: 'Tomek',
            historyRows: [
                {
                    id: 7,
                    username: 'Alessandro',
                    action: 'angle_changed',
                    entity: 'Austin',
                    field: 'value',
                    oldValue: '30',
                    newValue: '45',
                    createdAt: '2026-06-08T12:00:00.000Z',
                },
            ],
        });
        globalThis.fetch = f;
        render(<App />);
        await waitFor(() => expect(screen.getAllByText('MAIN').length).toBeGreaterThan(0));

        act(() => { window.location.hash = '#/admin'; });
        flushHash();
        await waitFor(() => expect(screen.getByText('EXPORT')).toBeTruthy());

        fireEvent.click(screen.getByRole('button', { name: 'HISTORY' }));
        // History rows render a desktop (table) and a mobile (collapsed) variant;
        // CSS hides one per viewport, so entity/change text appears twice in the DOM.
        await waitFor(() => expect(screen.getByText('Alessandro')).toBeTruthy());
        expect(screen.getByText('Angle changed')).toBeTruthy();
        expect(screen.getAllByText('Austin').length).toBeGreaterThan(0);
        expect(screen.getAllByText('30 → 45').length).toBeGreaterThan(0);
        expect(f.mock.calls.some(([url]) => String(url).startsWith('/api/history'))).toBe(true);
    });
});

describe('App latest-change startup modal (Phase 4)', () => {
    it('shows a changed-database modal for another user and OK opens history', async () => {
        const f = makeApiRouter({
            sessionUser: 'Tomek',
            latestChange: { id: 8, username: 'Alessandro', createdAt: '2026-06-08T12:00:00.000Z' },
            historyRows: [{ id: 8, username: 'Alessandro', action: 'hold_added', entity: 'Austin', createdAt: '2026-06-08T12:00:00.000Z' }],
        });
        globalThis.fetch = f;
        render(<App />);
        await waitFor(() => expect(screen.getByText('Alessandro changed the catalog')).toBeTruthy());

        fireEvent.click(screen.getByRole('button', { name: 'OK' }));
        await waitFor(() => expect(window.location.hash).toBe('#/admin'));
        flushHash();
        await waitFor(() => expect(screen.getByText('Hold added')).toBeTruthy());
        expect(localStorage.getItem('angles_proto_v1_last_seen_change_id')).toBe('8');
    });

    it('does not show the changed-database modal for the current user own latest change', async () => {
        globalThis.fetch = makeApiRouter({
            sessionUser: 'Tomek',
            latestChange: { id: 9, username: 'Tomek', createdAt: '2026-06-08T12:00:00.000Z' },
        });
        render(<App />);
        await waitFor(() => expect(screen.getByRole('button', { name: 'ADMIN' })).toBeTruthy());
        expect(screen.queryByText(/changed the catalog/i)).toBeNull();
        expect(localStorage.getItem('angles_proto_v1_last_seen_change_id')).toBe('9');
    });

    it('does not show the changed-database modal for already seen changes', async () => {
        localStorage.setItem('angles_proto_v1_last_seen_change_id', '12');
        globalThis.fetch = makeApiRouter({
            sessionUser: 'Tomek',
            latestChange: { id: 12, username: 'Artsi', createdAt: '2026-06-08T12:00:00.000Z' },
        });
        render(<App />);
        await waitFor(() => expect(screen.getByRole('button', { name: 'ADMIN' })).toBeTruthy());
        expect(screen.queryByText(/changed the catalog/i)).toBeNull();
    });
});

describe('Access gate (v2.0)', () => {
    function lockedRouter({ needsSetup = false, unlockOk = true } = {}) {
        let unlocked = false;
        return vi.fn((url, init = {}) => {
            const method = init.method || 'GET';
            const json = (body, ok = true, status = 200) =>
                Promise.resolve({ ok, status, json: () => Promise.resolve(body) });
            if (url === '/api/session') return json({ username: null, latestChange: null });
            if (url === '/api/state' && method === 'GET') return unlocked ? json(sampleBody) : json({ error: 'locked' }, false, 401);
            if (url === '/api/account/status') return json({ needsSetup, setupTokenRequired: false, hasWorkshopCode: !needsSetup, username: null, workshop: false });
            if (url === '/api/account/unlock') {
                if (!unlockOk) return json({ error: 'invalid_code', message: 'Wrong workshop code.' }, false, 401);
                unlocked = true;
                return json({ ok: true });
            }
            if (url === '/api/account/setup') {
                unlocked = true;
                return json({ username: JSON.parse(init.body).username });
            }
            return Promise.reject(new Error(`unexpected fetch: ${method} ${url}`));
        });
    }

    it('asks for the workshop code instead of showing the catalog', async () => {
        globalThis.fetch = lockedRouter();
        render(<App />);
        await waitFor(() => expect(screen.getByText('Workshop access')).toBeTruthy());
        expect(screen.queryByText('Austin')).toBeNull();
    });

    it('opens the catalog after the right code', async () => {
        globalThis.fetch = lockedRouter();
        render(<App />);
        await waitFor(() => expect(screen.getByLabelText('Workshop code')).toBeTruthy());
        fireEvent.change(screen.getByLabelText('Workshop code'), { target: { value: 'saw-2026' } });
        fireEvent.click(screen.getByRole('button', { name: 'OPEN' }));
        await waitFor(() => expect(screen.getByText('Austin')).toBeTruthy());
    });

    it('shows the error for a wrong code and stays locked', async () => {
        globalThis.fetch = lockedRouter({ unlockOk: false });
        render(<App />);
        await waitFor(() => expect(screen.getByLabelText('Workshop code')).toBeTruthy());
        fireEvent.change(screen.getByLabelText('Workshop code'), { target: { value: 'nope-nope' } });
        fireEvent.click(screen.getByRole('button', { name: 'OPEN' }));
        await waitFor(() => expect(screen.getByRole('alert').textContent).toMatch(/wrong workshop code/i));
        expect(screen.queryByText('Austin')).toBeNull();
    });

    it('first run offers to create the admin', async () => {
        globalThis.fetch = lockedRouter({ needsSetup: true });
        render(<App />);
        await waitFor(() => expect(screen.getByText('Welcome to Angles')).toBeTruthy());
        fireEvent.change(screen.getByLabelText('Admin name'), { target: { value: 'Owner' } });
        fireEvent.change(screen.getByLabelText(/^Admin password/), { target: { value: 'long-password-1' } });
        fireEvent.change(screen.getByLabelText('Repeat password'), { target: { value: 'long-password-1' } });
        fireEvent.change(screen.getByLabelText(/^Workshop code/), { target: { value: 'saw-2026' } });
        fireEvent.click(screen.getByRole('button', { name: 'CREATE ADMIN' }));
        await waitFor(() => expect(globalThis.fetch).toHaveBeenCalledWith('/api/account/setup', expect.anything()));
    });
});

describe('Send to watch picks a station (v2.0)', () => {
    it('sends the selected holds to the chosen station', async () => {
        const base = makeApiRouter();
        const sent = [];
        globalThis.fetch = vi.fn((url, init = {}) => {
            if (url === '/api/watch?a=stations') {
                return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ stations: [{ id: 1, name: 'Saw 1', sentAt: 0, count: 0 }, { id: 2, name: 'Saw 2', sentAt: 0, count: 3 }] }) });
            }
            if (url === '/api/watch?a=send') {
                sent.push(JSON.parse(init.body));
                return Promise.resolve({ ok: true, status: 200, json: () => Promise.resolve({ ok: true, count: 1, t: 1 }) });
            }
            return base(url, init);
        });
        render(<App />);
        await waitFor(() => expect(screen.getByText('Austin')).toBeTruthy());
        fireEvent.click(screen.getByText('Austin'));
        fireEvent.click(screen.getByRole('button', { name: 'Send to watch' }));
        await waitFor(() => expect(screen.getByText('Saw 2')).toBeTruthy());
        fireEvent.click(screen.getByText('Saw 2'));
        await waitFor(() => expect(sent).toEqual([{ station: 2, holds: ['Austin'] }]));
    });
});

describe('Stale save merge (v2.0)', () => {
    it('combines my new hold with a hold another admin saved meanwhile', async () => {
        const puts = [];
        let stateGets = 0;
        const theirs = {
            data: { ...sampleBody.data, holds: [...sampleBody.data.holds, { id: 'h9', name: 'Their Hold' }] },
            revision: 3,
        };
        globalThis.fetch = vi.fn((url, init = {}) => {
            const method = init.method || 'GET';
            const json = (body, ok = true, status = 200) => Promise.resolve({ ok, status, json: () => Promise.resolve(body) });
            if (url === '/api/session') return json({ username: 'Tomek', latestChange: null });
            if (url === '/api/state' && method === 'GET') return json(++stateGets === 1 ? sampleBody : theirs);
            if (url === '/api/state' && method === 'PUT') {
                const body = JSON.parse(init.body);
                puts.push(body);
                if (body.revision === 2) return json({ error: 'stale_revision', currentRevision: 3 }, false, 409);
                return json({ data: body.data, revision: 4, changes: 1 });
            }
            return Promise.reject(new Error(`unexpected fetch: ${method} ${url}`));
        });
        render(<App />);
        await waitFor(() => expect(screen.getAllByText('MAIN').length).toBeGreaterThan(0));
        act(() => { window.location.hash = '#/admin'; });
        flushHash();
        await waitFor(() => expect(screen.getByText('EXPORT')).toBeTruthy());

        fireEvent.change(screen.getByPlaceholderText('NEW'), { target: { value: 'My Hold' } });
        fireEvent.click(screen.getByRole('button', { name: '+' }));
        await act(async () => {
            fireEvent.click(screen.getByRole('button', { name: /save/i }));
        });

        await waitFor(() => expect(puts).toHaveLength(2));
        expect(puts[1].revision).toBe(3);
        const names = puts[1].data.holds.map((h) => h.name).sort();
        expect(names).toEqual(['Austin', 'My Hold', 'Their Hold']);
    });
});
