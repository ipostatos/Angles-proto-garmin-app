import { describe, it, expect, beforeEach, vi } from 'vitest';
import Anthropic from '@anthropic-ai/sdk';
import { handleAi, cleanDraft, validChips, modelFor, AI_MODEL } from './ai.js';
import { openKey, sealKey } from './_lib/aiKey.js';
import { aiChips, draftToState } from '../src/domain/sheet/aiDraft.js';
import { problems } from '../src/domain/sheet/editorModel.js';
import { buildSessionCookie, passwordFingerprint, signSession } from './_lib/session.js';
import { hashPassword } from './_lib/password.js';

const SECRET = 'ai-test-secret';
const KEY = 'sk-ant-api03-' + 'x'.repeat(40) + 'WXYZ';
const PW = 'correct horse battery';
const JPEG = `data:image/jpeg;base64,${Buffer.from('fake-jpeg').toString('base64')}`;
const CHIPS = [{ id: 'm36.2', v: 36.2, s: false }, { id: 's18.4', v: 18.4, s: true }];

function mockRes() {
    return {
        statusCode: null, body: undefined, headers: {},
        status(c) { this.statusCode = c; return this; },
        setHeader(k, v) { this.headers[k] = v; },
        json(o) { this.body = o; return this; },
    };
}
function memStore(init = { enabled: false, key: null }) {
    let v = init;
    return { async get() { return v; }, async set(n) { v = n; }, peek: () => v };
}
const memRate = () => {
    const m = new Map();
    return {
        async getFailureCount(k) { return m.get(k) || 0; },
        async recordFailure(k) { m.set(k, (m.get(k) || 0) + 1); },
        async clearFailures(k) { m.delete(k); },
        m,
    };
};
const settings = { logEvent: vi.fn(async () => {}) };

let admin, lookupUser;
beforeEach(() => {
    process.env.SESSION_SECRET = SECRET;
    // a real password hash, so the confirmations check PW; the cookie carries its fingerprint
    const pw = hashPassword(PW);
    admin = buildSessionCookie(signSession('Tomek', { secret: SECRET, fp: passwordFingerprint(pw.hash) }), { secure: false });
    lookupUser = async (name) => (name === 'Tomek' ? { username: 'Tomek', pass_hash: pw.hash, salt: pw.salt } : null);
});

async function call(req, opts) {
    const res = mockRes();
    await handleAi({ headers: { cookie: admin }, query: {}, ...req }, res, { settings, secret: SECRET, lookupUser, rateStore: memRate(), ...opts });
    return res;
}

function fakeClient(reply) {
    const create = vi.fn(async () => (typeof reply === 'function' ? reply() : reply));
    return { factory: vi.fn(() => ({ messages: { create } })), create };
}

describe('AI endpoint', () => {
    it('admin only', async () => {
        const res = await call({ headers: {}, method: 'GET' }, { store: memStore() });
        expect(res.statusCode).toBe(401);
    });

    it('status never returns the key, only its last 4', async () => {
        const store = memStore({ enabled: true, key: sealKey(KEY, SECRET) });
        const res = await call({ method: 'GET' }, { store });
        expect(res.body).toEqual({ configured: true, last4: 'WXYZ', enabled: true, model: 'claude-haiku-5-5', keyUnreadable: false });
        expect(JSON.stringify(res.body)).not.toContain('sk-ant');
    });

    it('a key sealed with another secret counts as not set', async () => {
        const store = memStore({ enabled: true, key: sealKey(KEY, 'old-secret') });
        const res = await call({ method: 'GET' }, { store });
        expect(res.body.configured).toBe(false);
        expect(res.body.keyUnreadable).toBe(true);
    });

    it('sealed key is not readable in storage and opens back', () => {
        const sealed = sealKey(KEY, SECRET);
        expect(JSON.stringify(sealed)).not.toContain(KEY.slice(10, 30));
        expect(openKey(sealed, SECRET)).toBe(KEY);
        expect(openKey(sealed, 'other')).toBe(null);
    });

    it('only Haiku 5.5 can be used', () => {
        expect(AI_MODEL).toBe('claude-haiku-5-5');
        expect(() => modelFor('claude-sonnet-5-5')).toThrow();
        expect(() => modelFor('claude-opus-5-5')).toThrow();
    });
});

describe('saving the key', () => {
    it('needs the admin password', async () => {
        const store = memStore();
        const c = fakeClient({});
        const rateStore = memRate();
        const res = await call({ method: 'POST', query: { op: 'key' }, body: { key: KEY, currentPassword: 'wrong password 1' } }, { store, client: c.factory, rateStore });
        expect(res.statusCode).toBe(403);
        expect([...rateStore.m.values()]).toEqual([1]);
        expect(c.factory).not.toHaveBeenCalled();
        expect(store.peek().key).toBe(null);
    });
});

describe('saving the key (right password)', () => {
    it('checks the key with a tiny Haiku call, stores it sealed, switches AI on', async () => {
        const store = memStore();
        const c = fakeClient({ stop_reason: 'end_turn', content: [] });
        const res = await call({ method: 'POST', query: { op: 'key' }, body: { key: KEY, currentPassword: PW } }, { store, client: c.factory });
        expect(res.statusCode).toBe(200);
        expect(res.body).toEqual({ ok: true, last4: 'WXYZ' });
        expect(c.create.mock.calls[0][0]).toMatchObject({ model: 'claude-haiku-5-5', max_tokens: 5 });
        expect(store.peek().enabled).toBe(true);
        expect(JSON.stringify(store.peek())).not.toContain(KEY);
        expect(openKey(store.peek().key, SECRET)).toBe(KEY);
    });

    it('a key Anthropic rejects is not stored', async () => {
        const store = memStore();
        const err = new Anthropic.AuthenticationError(401, { error: { message: 'invalid x-api-key' } }, 'invalid x-api-key', new Headers());
        const c = fakeClient(() => { throw err; });
        const res = await call({ method: 'POST', query: { op: 'key' }, body: { key: KEY, currentPassword: PW } }, { store, client: c.factory });
        expect(res.body.error).toBe('key_rejected');
        expect(store.peek().key).toBe(null);
    });

    it('forget removes the key', async () => {
        const store = memStore({ enabled: true, key: sealKey(KEY, SECRET) });
        const res = await call({ method: 'POST', query: { op: 'forget' }, body: { currentPassword: PW } }, { store });
        expect(res.statusCode).toBe(200);
        expect(store.peek()).toEqual({ enabled: true, key: null });
    });
});

describe('sketch', () => {
    const on = () => memStore({ enabled: true, key: sealKey(KEY, SECRET) });
    const answer = {
        stop_reason: 'end_turn',
        usage: { input_tokens: 2000, output_tokens: 900 },
        content: [{ type: 'text', text: JSON.stringify({
            parts: [{ points: [{ x: 0, y: 700 }, { x: 300, y: 0 }, { x: 600, y: 700 }] }],
            labels: [{ angle: 'm36.2', od: false, edges: [{ part: 0, edge: 2 }] }, { angle: 's18.4', od: false, edges: [{ part: 0, edge: 0 }] }],
        }) }],
    };

    it('refuses when AI is off', async () => {
        const res = await call({ method: 'POST', query: { op: 'sketch' }, body: { title: 'X', chips: CHIPS, image: JPEG } }, { store: memStore({ enabled: false, key: sealKey(KEY, SECRET) }) });
        expect(res.statusCode).toBe(409);
    });

    it('calls Haiku 5.5 with the photo and the catalog angles, returns a clean draft', async () => {
        const c = fakeClient(answer);
        const res = await call({ method: 'POST', query: { op: 'sketch' }, body: { title: 'Sample', chips: CHIPS, image: JPEG } }, { store: on(), client: c.factory });
        expect(res.statusCode).toBe(200);
        expect(c.factory).toHaveBeenCalledWith(KEY);
        const req = c.create.mock.calls[0][0];
        expect(req.model).toBe('claude-haiku-5-5');
        expect(req.output_config.format.schema.properties.labels.items.properties.angle.enum).toEqual(['m36.2', 's18.4']);
        expect(req.messages[0].content[0].source.media_type).toBe('image/jpeg');
        expect(res.body.parts).toHaveLength(1);
        expect(res.body.labels.map(l => l.angle)).toEqual(['m36.2', 's18.4']);
    });

    it('the server answer opens in the editor as is (the seam)', async () => {
        const c = fakeClient(answer);
        const rows = [{ value: 36.2, saw: 'main' }, { value: 18.4, saw: 'stefan' }];
        const chips = aiChips(rows);
        const res = await call({ method: 'POST', query: { op: 'sketch' }, body: { title: 'Sample', chips, image: JPEG } }, { store: on(), client: c.factory });
        const st = draftToState(res.body, chips);
        expect(st.parts).toHaveLength(1);
        expect(problems(st, rows)).toEqual([]);
    });

    it('rejects bad input before spending a request', async () => {
        const c = fakeClient(answer);
        const bad = [
            { title: 'X', chips: [{ id: 'm36.2', v: 40, s: false }], image: JPEG },
            { title: 'X', chips: CHIPS, image: 'data:text/html;base64,AAAA' },
            { title: '', chips: CHIPS, image: JPEG },
        ];
        for (const body of bad) {
            const res = await call({ method: 'POST', query: { op: 'sketch' }, body }, { store: on(), client: c.factory });
            expect(res.statusCode).toBe(400);
        }
        expect(c.create).not.toHaveBeenCalled();
    });

    it('stops after 40 drafts in 15 minutes', async () => {
        const c = fakeClient(answer);
        const rateStore = memRate();
        rateStore.m.set('ai-sketch:Tomek', 40);
        const res = await call({ method: 'POST', query: { op: 'sketch' }, body: { title: 'X', chips: CHIPS, image: JPEG } }, { store: on(), client: c.factory, rateStore });
        expect(res.statusCode).toBe(429);
        expect(c.create).not.toHaveBeenCalled();
    });

    it('a rejected key is reported, not a server error', async () => {
        const err = new Anthropic.AuthenticationError(401, { error: { message: 'invalid x-api-key' } }, 'invalid x-api-key', new Headers());
        const c = fakeClient(() => { throw err; });
        const res = await call({ method: 'POST', query: { op: 'sketch' }, body: { title: 'X', chips: CHIPS, image: JPEG } }, { store: on(), client: c.factory });
        expect(res.statusCode).toBe(400);
        expect(res.body.error).toBe('key_rejected');
    });
});

describe('draft cleaning', () => {
    it('drops unknown angles, missing edges and broken parts', () => {
        const d = cleanDraft({
            parts: [{ points: [{ x: 0, y: 0 }, { x: 1, y: 1 }] }, { points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }] }],
            labels: [{ angle: 'm99', od: false, edges: [{ part: 0, edge: 0 }] }, { angle: 'm36.2', od: true, edges: [{ part: 0, edge: 0 }, { part: 1, edge: 5 }] }],
        }, ['m36.2']);
        expect(d.parts).toHaveLength(1);
        // the broken part 0 is gone; part 1 becomes 0 and keeps only its real edges
        expect(d.labels).toEqual([]);
        const d2 = cleanDraft({
            parts: [{ points: [{ x: 0, y: 0 }] }, { points: [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 0, y: 10 }] }],
            labels: [{ angle: 'm36.2', od: false, edges: [{ part: 1, edge: 2 }, { part: 0, edge: 0 }] }],
        }, ['m36.2']);
        expect(d2.labels).toEqual([{ angle: 'm36.2', od: false, edges: [{ part: 0, edge: 2 }] }]);
    });
    it('chip ids must match their value and saw', () => {
        expect(validChips(CHIPS)).toEqual(CHIPS);
        expect(validChips([{ id: 's18.4', v: 18.4, s: false }])).toBe(null);
    });
});
