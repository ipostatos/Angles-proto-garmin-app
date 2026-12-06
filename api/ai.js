// AI draft of a hold drawing from a photo of the paper sketch (admin only).
//   GET  /api/ai                 → { configured, last4, enabled, model }
//   POST /api/ai?op=key          { key, currentPassword } → checks and stores the Anthropic key (encrypted)
//   POST /api/ai?op=forget       { currentPassword }      → removes the key
//   POST /api/ai?op=enabled      { enabled }              → shows / hides "From photo (AI)"
//   POST /api/ai?op=sketch       { title, chips, image }  → { parts, labels } draft for the editor
// Owner rule (06.12.2026): only claude-haiku-5-5, never a pricier model.
import Anthropic from '@anthropic-ai/sdk';
import { getAdminUser } from './_lib/session.js';
import { authenticateUser } from './_lib/auth.js';
import { getUserByUsername } from './_lib/db.js';
import { getClientIp, PayloadTooLargeError, readJsonBody } from './_lib/http.js';
import { neonRateLimitStore } from './_lib/rateLimitStore.js';
import { neonSettingsStore } from './_lib/settingsStore.js';
import { clearFailures, isRateLimited, rateLimitKey, recordFailure } from './_lib/rateLimit.js';
import { neonAiStore } from './_lib/aiStore.js';
import { looksLikeAnthropicKey, openKey, sealKey } from './_lib/aiKey.js';
import { SYSTEM, schema, userText } from './_lib/aiPrompt.js';

export const AI_MODEL = 'claude-haiku-5-5';
export const MAX_IMAGE_BYTES = 2_500_000;
export const SKETCHES_PER_15_MIN = 40;
const IMAGE_RE = /^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/=]+)$/;
const ID_RE = /^[ms]\d{1,2}(\.\d{1,2})?$/;
const SMALL_BODY = 8 * 1024;
const SKETCH_BODY = Math.ceil(MAX_IMAGE_BYTES * 4 / 3) + 32 * 1024;

/** The only way this server builds a model client. Refuses any other model. */
export function modelFor(model) {
    if (model !== AI_MODEL) throw new Error(`Only ${AI_MODEL} is allowed.`);
    return model;
}

const defaultClient = (apiKey) => new Anthropic({ apiKey, maxRetries: 1, timeout: 90_000 });

function apiErrorStatus(err) {
    if (err instanceof Anthropic.AuthenticationError || err instanceof Anthropic.PermissionDeniedError) {
        return [400, 'key_rejected', 'Anthropic did not accept the API key.'];
    }
    if (err instanceof Anthropic.RateLimitError) return [429, 'ai_busy', 'Anthropic rate limit reached. Try again in a minute.'];
    if (err instanceof Anthropic.BadRequestError) return [400, 'ai_rejected', `Anthropic: ${err.error?.error?.message || err.message}`];
    if (err instanceof Anthropic.APIError) return [502, 'ai_failed', 'Anthropic did not answer. Try again.'];
    return null;
}

export function validChips(chips) {
    if (!Array.isArray(chips) || chips.length < 1 || chips.length > 128) return null;
    const out = [], seen = new Set();
    for (const c of chips) {
        if (!c || !ID_RE.test(c.id) || seen.has(c.id) || !Number.isFinite(c.v) || c.v < 0 || c.v > 90 || typeof c.s !== 'boolean') return null;
        if ((c.id[0] === 's') !== c.s || Number(c.id.slice(1)) !== c.v) return null;
        seen.add(c.id);
        out.push({ id: c.id, v: c.v, s: c.s });
    }
    return out;
}

/** Keep only what the editor can use: finite points, known angle ids, edges that exist. */
export function cleanDraft(raw, ids) {
    const fin = n => Number.isFinite(n) && n >= -500 && n <= 1500;
    const all = (Array.isArray(raw?.parts) ? raw.parts : []).slice(0, 64)
        .map(p => (Array.isArray(p?.points) ? p.points : []).slice(0, 64).filter(q => fin(q?.x) && fin(q?.y)).map(q => ({ x: q.x, y: q.y })));
    // labels name parts by their index in the answer: renumber after dropping broken parts
    const newIndex = new Map();
    const parts = [];
    all.forEach((p, i) => { if (p.length >= 3) { newIndex.set(i, parts.length); parts.push({ points: p }); } });
    const labels = (Array.isArray(raw?.labels) ? raw.labels : []).slice(0, 128)
        .filter(l => ids.includes(l?.angle))
        .map(l => ({
            angle: l.angle,
            od: l.od === true,
            edges: (Array.isArray(l.edges) ? l.edges : []).slice(0, 32)
                .filter(e => Number.isInteger(e?.edge) && newIndex.has(e?.part) && e.edge >= 0 && e.edge < parts[newIndex.get(e.part)].points.length)
                .map(e => ({ part: newIndex.get(e.part), edge: e.edge })),
        }))
        .filter(l => l.edges.length);
    return { parts, labels };
}

async function confirmPassword(req, res, deps, username, body) {
    const key = rateLimitKey(getClientIp(req), `password:${username}`);
    if (await isRateLimited(deps.rate, key, deps.now)) {
        res.status(429).json({ error: 'too_many_attempts' });
        return false;
    }
    if (!(await authenticateUser(username, body.currentPassword, deps.lookupUser))) {
        await recordFailure(deps.rate, key, deps.now);
        res.status(403).json({ error: 'wrong_password', message: 'Your password is not correct.' });
        return false;
    }
    await clearFailures(deps.rate, key);
    return true;
}

async function status(res, deps) {
    const s = await deps.store.get();
    const usable = s.key ? openKey(s.key, deps.secret) !== null : false;
    res.status(200).json({ configured: usable, last4: usable ? s.key.last4 : null, enabled: s.enabled, model: AI_MODEL, keyUnreadable: Boolean(s.key) && !usable });
}

async function saveKey(req, res, deps, username) {
    const body = await readJsonBody(req, { maxBytes: SMALL_BODY });
    if (!(await confirmPassword(req, res, deps, username, body))) return;
    if (!looksLikeAnthropicKey(body.key)) {
        res.status(400).json({ error: 'invalid_key', message: 'This does not look like an Anthropic API key (sk-ant-…).' });
        return;
    }
    const apiKey = body.key.trim();
    // a few tokens on the cheapest model: proves the key works before we keep it
    try {
        await deps.client(apiKey).messages.create({
            model: modelFor(AI_MODEL), max_tokens: 5, thinking: { type: 'disabled' },
            messages: [{ role: 'user', content: 'Hi' }],
        });
    } catch (err) {
        const mapped = apiErrorStatus(err);
        if (!mapped) throw err;
        res.status(mapped[0]).json({ error: mapped[1], message: mapped[2] });
        return;
    }
    const current = await deps.store.get();
    await deps.store.set({ enabled: current.enabled || !current.key, key: sealKey(apiKey, deps.secret) });
    await deps.settings.logEvent({ username, action: 'ai_key_set', entity: null });
    res.status(200).json({ ok: true, last4: apiKey.slice(-4) });
}

async function forgetKey(req, res, deps, username) {
    const body = await readJsonBody(req, { maxBytes: SMALL_BODY });
    if (!(await confirmPassword(req, res, deps, username, body))) return;
    const current = await deps.store.get();
    await deps.store.set({ enabled: current.enabled, key: null });
    await deps.settings.logEvent({ username, action: 'ai_key_removed', entity: null });
    res.status(200).json({ ok: true });
}

async function setEnabled(req, res, deps, username) {
    const body = await readJsonBody(req, { maxBytes: SMALL_BODY });
    if (typeof body.enabled !== 'boolean') {
        res.status(400).json({ error: 'invalid_body' });
        return;
    }
    const current = await deps.store.get();
    await deps.store.set({ ...current, enabled: body.enabled });
    await deps.settings.logEvent({ username, action: body.enabled ? 'ai_enabled' : 'ai_disabled', entity: null });
    res.status(200).json({ ok: true });
}

async function sketch(req, res, deps, username) {
    const s = await deps.store.get();
    const apiKey = s.key ? openKey(s.key, deps.secret) : null;
    if (!s.enabled || !apiKey) {
        res.status(409).json({ error: 'ai_off', message: 'AI drafts are off or no API key is set (SETTINGS).' });
        return;
    }
    const limitKey = `ai-sketch:${username}`;
    if (await isRateLimited(deps.rate, limitKey, deps.now, { maxFailures: SKETCHES_PER_15_MIN })) {
        res.status(429).json({ error: 'too_many_sketches', message: 'Too many AI drafts in a short time. Wait a few minutes.' });
        return;
    }
    const body = await readJsonBody(req, { maxBytes: SKETCH_BODY });
    const chips = validChips(body.chips);
    const title = typeof body.title === 'string' ? body.title.trim().slice(0, 120) : '';
    const m = typeof body.image === 'string' ? body.image.match(IMAGE_RE) : null;
    if (!chips || !title || !m || Buffer.byteLength(m[2], 'base64') > MAX_IMAGE_BYTES) {
        res.status(400).json({ error: 'invalid_body', message: 'Need the hold name, its catalog angles and a photo up to 2.5 MB.' });
        return;
    }
    await recordFailure(deps.rate, limitKey, deps.now); // counts drafts, not failures
    const ids = chips.map(c => c.id);
    let answer;
    try {
        answer = await deps.client(apiKey).messages.create({
            model: modelFor(AI_MODEL),
            max_tokens: 16000,
            system: SYSTEM,
            output_config: { effort: 'medium', format: { type: 'json_schema', schema: schema(ids) } },
            messages: [{
                role: 'user',
                content: [
                    { type: 'image', source: { type: 'base64', media_type: `image/${m[1]}`, data: m[2] } },
                    { type: 'text', text: userText(title, chips) },
                ],
            }],
        });
    } catch (err) {
        const mapped = apiErrorStatus(err);
        if (!mapped) throw err;
        res.status(mapped[0]).json({ error: mapped[1], message: mapped[2] });
        return;
    }
    if (answer.stop_reason !== 'end_turn') {
        res.status(422).json({ error: 'ai_no_answer', message: answer.stop_reason === 'refusal' ? 'The model declined this photo.' : 'The model did not finish. Try again.' });
        return;
    }
    let raw;
    try { raw = JSON.parse(answer.content.find(b => b.type === 'text')?.text || ''); } catch { raw = null; }
    const draft = cleanDraft(raw, ids);
    if (!draft.parts.length) {
        res.status(422).json({ error: 'ai_no_parts', message: 'No parts found on the photo. Try a straighter, brighter photo or draw it.' });
        return;
    }
    res.status(200).json({ ...draft, usage: { input: answer.usage?.input_tokens ?? 0, output: answer.usage?.output_tokens ?? 0 } });
}

/** Testable handler: storage, model client, secret and clock are injected. */
export async function handleAi(req, res, opts = {}) {
    const deps = {
        store: opts.store ?? neonAiStore,
        settings: opts.settings ?? neonSettingsStore,
        rate: opts.rateStore ?? neonRateLimitStore,
        lookupUser: opts.lookupUser ?? getUserByUsername,
        client: opts.client ?? defaultClient,
        secret: opts.secret ?? process.env.SESSION_SECRET,
        now: opts.now ?? Date.now(),
    };
    try {
        const username = await getAdminUser(req.headers?.cookie, deps.lookupUser);
        if (!username) {
            res.status(401).json({ error: 'unauthorized' });
            return;
        }
        if (req.method === 'GET') return await status(res, deps);
        if (req.method !== 'POST') {
            res.status(405).json({ error: 'Method not allowed' });
            return;
        }
        const op = req.query?.op;
        if (op === 'key') return await saveKey(req, res, deps, username);
        if (op === 'forget') return await forgetKey(req, res, deps, username);
        if (op === 'enabled') return await setEnabled(req, res, deps, username);
        if (op === 'sketch') return await sketch(req, res, deps, username);
        res.status(404).json({ error: 'not_found' });
    } catch (err) {
        if (err instanceof PayloadTooLargeError) {
            res.status(413).json({ error: err.code, message: err.message });
            return;
        }
        console.error('ai failed:', err?.message);
        res.status(500).json({ error: 'server_error' });
    }
}

export default function handler(req, res) {
    return handleAi(req, res);
}
