// Garmin watch + stations, one function:
//
// Watch (header `Authorization: Bearer <token>`, token issued by ?a=pair):
//   GET  /api/watch            → 200 { r, h, s, t, n }  catalog + its station's selection
//                                401 { e: 'unpaired' } | 403 { e: 'pending', c: code }
//   POST /api/watch?a=pair     → { c: code, q: claim, k: token } six digits for the admin
//                                (15 min), the one-time claim the watch shows as a QR
//                                (https://avacut.vercel.app/#/pair/<claim>) and the watch's
//                                new token; with a waiting token: { c, q } only
//
// Web (admin session or workshop-code device):
//   GET  /api/watch?a=stations → { stations: [{ id, name, sentAt, count, watches? }] } (watches: admin only)
//   POST /api/watch?a=send     { station, holds } → "Send to watch" for one station
//
// Admin only:
//   POST /api/watch?a=station  { name } create · { id, delete: true } delete
//   POST /api/watch?a=open     opens pairing for 10 minutes (watches can ask for codes only then)
//   POST /api/watch?a=approve  { code, station, label } pair the watch that shows `code`
//   POST /api/watch?a=claiminfo { claim } → { code }: the 6 digits that watch shows, so the
//                                admin can check the link belongs to the watch in hand
//   POST /api/watch?a=claim    { claim, station | newStation, label } pair the watch whose
//                                QR was scanned (newStation creates the station too)
//   POST /api/watch?a=move     { watch, station } move a watch · { watch, station: null } unpair
//
// Response field names stay short: Connect IQ responses must stay small.
import crypto from 'node:crypto';
import { getState } from './_lib/stateService.js';
import { neonStore } from './_lib/stateStore.js';
import { neonStationStore } from './_lib/stationStore.js';
import { neonSettingsStore } from './_lib/settingsStore.js';
import { neonRateLimitStore } from './_lib/rateLimitStore.js';
import { isRateLimited, rateLimitKey, recordFailure } from './_lib/rateLimit.js';
import { canRead, resolveReader } from './_lib/access.js';
import { getUserByUsername } from './_lib/db.js';
import { getClientIp, PayloadTooLargeError, readJsonBody } from './_lib/http.js';

export const MAX_SENT_HOLDS = 200;
export const PAIR_TTL_MS = 15 * 60 * 1000;
export const MAX_PENDING_PAIRS = 50;
export const MAX_UNKNOWN_TOKENS = 30; // per network per 15 min
export const PAIRING_WINDOW_MS = 10 * 60 * 1000;
const MAX_NAME = 40;

/**
 * Saw setting the operator dials in: MAIN = stored edge angle, STEFAN =
 * 90 - edge (panel upright); a tilt above 45 is folded to 90 - tilt. Mirror of sawSetting in src/core/setting.ts;
 * kept as plain JS here so the serverless function does not depend on a
 * TypeScript build. api/watch.test.js checks both give the same numbers.
 */
export function watchSetting(saw, value) {
    const v = Number(value);
    const tilt = saw === 'stefan' ? 90 - v : v;
    return tilt > 45 ? 90 - tilt : tilt;
}

/**
 * Compact catalog for the watch. Values are SAW SETTINGS (blade tilt), so
 * every watch version shows the tilt and its high-to-low order is the tilt
 * order (workshop decision 2026-12-03).
 */
export function toWatchCatalog(data) {
    const holds = Array.isArray(data?.holds) ? data.holds : [];
    const angles = Array.isArray(data?.angles) ? data.angles : [];
    const pick = (id, saw) => angles
        .filter(a => a.holdId === id && a.saw === saw)
        .map(a => watchSetting(saw, a.value))
        .sort((x, y) => x - y);
    return holds
        .map(h => [h.name, pick(h.id, 'main'), pick(h.id, 'stefan')])
        .sort((a, b) => a[0].localeCompare(b[0], undefined, { sensitivity: 'base' }));
}

/** Bearer token from the watch: 32..128 hex/base64url characters. */
export function watchTokenHash(req) {
    const auth = req.headers?.authorization;
    const m = typeof auth === 'string' ? auth.match(/^Bearer ([A-Za-z0-9_-]{32,128})$/) : null;
    return m ? crypto.createHash('sha256').update(m[1]).digest('hex') : null;
}

export function newWatchToken() {
    return crypto.randomBytes(24).toString('base64url'); // 32 characters
}

/** One-time pairing claim shown as a QR: 16 random bytes, 22 base64url characters. */
export function newClaim() {
    return crypto.randomBytes(16).toString('base64url');
}

/** Only the hash of a claim is stored. */
export function claimHash(claim) {
    return crypto.createHash('sha256').update(claim).digest('hex');
}

const CLAIM_RE = /^[A-Za-z0-9_-]{22}$/;
const NO_CLAIM = { error: 'no_claim', message: 'This QR code is no longer valid. Press START on the watch and scan again.' };

export function newPairCode() {
    return String(crypto.randomInt(0, 1_000_000)).padStart(6, '0');
}

const cleanName = (v) => (typeof v === 'string' ? v.trim().slice(0, MAX_NAME) : '');
const asId = (v) => (Number.isInteger(Number(v)) && Number(v) > 0 ? Number(v) : null);

async function watchRead(req, res, d) {
    // unknown tokens are counted, so tokens cannot be guessed (or the DB hammered) in bulk
    const key = rateLimitKey(getClientIp(req), 'watch-token');
    if (await isRateLimited(d.rate, key, d.now, { maxFailures: MAX_UNKNOWN_TOKENS })) {
        res.status(429).json({ e: 'slow_down' });
        return;
    }
    const tokenHash = watchTokenHash(req);
    const device = tokenHash ? await d.stations.findDevice(tokenHash) : null;
    if (!device) {
        await recordFailure(d.rate, key, d.now);
        res.status(401).json({ e: 'unpaired' });
        return;
    }
    if (device.stationId == null) {
        const live = device.pairExpires > d.now;
        res.status(403).json({ e: 'pending', c: live ? device.pairCode : null });
        return;
    }
    const { data, revision } = await getState(d.state);
    await d.stations.touchDevice(tokenHash);
    res.status(200).json({
        r: revision,
        h: toWatchCatalog(data),
        s: device.holds,
        t: device.sentAt,
        n: device.stationName,
    });
}

async function watchPair(req, res, d) {
    // Codes are handed out only while an admin has pairing open, so a flood
    // outside that window does nothing and inside it lasts minutes at most.
    if ((await d.stations.pairingOpenUntil()) <= d.now) {
        res.status(403).json({ e: 'closed' });
        return;
    }
    // Every pairing request counts against the network, so the table cannot be flooded.
    const key = rateLimitKey(getClientIp(req), 'watch-pair');
    if (await isRateLimited(d.rate, key, d.now, { maxFailures: 10 })) {
        res.status(429).json({ e: 'slow_down' });
        return;
    }
    await recordFailure(d.rate, key, d.now, { windowMs: PAIR_TTL_MS });

    // A watch that is already waiting keeps its token and gets a fresh code;
    // anything else gets a new server-made token (strong on every device).
    let tokenHash = watchTokenHash(req);
    let token = null;
    if (!tokenHash || !(await d.stations.findDevice(tokenHash))) {
        token = newWatchToken();
        tokenHash = watchTokenHash({ headers: { authorization: `Bearer ${token}` } });
    }
    for (let attempt = 0; attempt < 5; attempt++) {
        const code = newPairCode();
        const claim = newClaim();
        try {
            const { alreadyPaired } = await d.stations.startPairing(tokenHash, code, claimHash(claim), d.now + PAIR_TTL_MS, MAX_PENDING_PAIRS);
            res.status(200).json(alreadyPaired ? { ok: true } : { c: code, q: claim, ...(token ? { k: token } : {}) });
            return;
        } catch (err) {
            if (err?.code !== '23505') throw err; // code already shown by another waiting watch: draw again
        }
    }
    res.status(503).json({ e: 'busy' });
}

async function webAction(req, res, d, action) {
    const reader = await resolveReader(req.headers?.cookie, d.settings, { lookupUser: d.lookupUser });
    if (!canRead(reader)) {
        res.status(401).json({ error: 'locked' });
        return;
    }
    const admin = reader.username;

    if (action === 'stations' && req.method === 'GET') {
        const list = await d.stations.listStations();
        res.status(200).json({
            stations: list.map((s) => ({
                id: s.id, name: s.name, sentAt: s.sentAt, count: s.holds.length,
                ...(admin ? { watches: s.watches } : {}),
            })),
            ...(admin ? { pairingOpenUntil: await d.stations.pairingOpenUntil() } : {}),
        });
        return;
    }
    if (req.method !== 'POST') {
        res.status(405).json({ error: 'Method not allowed' });
        return;
    }
    const body = await readJsonBody(req, { maxBytes: 16 * 1024 });

    if (action === 'send') {
        const station = asId(body?.station);
        const sent = body?.holds;
        if (!station || !Array.isArray(sent) || sent.length > MAX_SENT_HOLDS) {
            res.status(400).json({ error: 'invalid_body' });
            return;
        }
        // Keep only names that exist in the catalog.
        const { data } = await getState(d.state);
        const known = new Set((data?.holds ?? []).map(h => h.name));
        const holds = [...new Set(sent.filter(n => typeof n === 'string' && known.has(n)))];
        const t = await d.stations.sendToStation(station, holds);
        if (t == null) {
            res.status(404).json({ error: 'no_station' });
            return;
        }
        res.status(200).json({ ok: true, count: holds.length, t });
        return;
    }

    if (!admin) {
        res.status(403).json({ error: 'admin_only' });
        return;
    }
    if (action === 'station') {
        if (body?.delete) {
            const ok = asId(body.id) && await d.stations.deleteStation(asId(body.id));
            res.status(ok ? 200 : 404).json(ok ? { ok: true } : { error: 'no_station' });
            return;
        }
        const name = cleanName(body?.name);
        if (!name) {
            res.status(400).json({ error: 'invalid_body', message: 'Enter a station name.' });
            return;
        }
        const created = await d.stations.createStation(name);
        res.status(created ? 200 : 409).json(created ?? { error: 'exists', message: 'A station with this name already exists.' });
        return;
    }
    if (action === 'open') {
        const until = await d.stations.openPairing(PAIRING_WINDOW_MS);
        res.status(200).json({ ok: true, until });
        return;
    }
    if (action === 'approve') {
        const code = typeof body?.code === 'string' ? body.code.replace(/\s/g, '') : '';
        const station = asId(body?.station);
        if (!/^\d{6}$/.test(code) || !station) {
            res.status(400).json({ error: 'invalid_body', message: 'Enter the 6-digit code shown on the watch.' });
            return;
        }
        // Six digits are guessable at scale, so wrong codes are throttled like logins.
        const key = rateLimitKey(getClientIp(req), `approve:${admin}`);
        if (await isRateLimited(d.rate, key, d.now)) {
            res.status(429).json({ error: 'too_many_attempts' });
            return;
        }
        const ok = await d.stations.approvePairing(code, station, cleanName(body?.label) || null);
        if (!ok) {
            await recordFailure(d.rate, key, d.now);
            res.status(404).json({ error: 'no_code', message: 'No watch is waiting with this code. Start pairing on the watch again.' });
            return;
        }
        res.status(200).json({ ok: true });
        return;
    }
    if (action === 'claiminfo') {
        const claim = typeof body?.claim === 'string' && CLAIM_RE.test(body.claim) ? body.claim : null;
        if (!claim) {
            res.status(400).json({ error: 'invalid_body' });
            return;
        }
        const key = rateLimitKey(getClientIp(req), `claim:${admin}`);
        if (await isRateLimited(d.rate, key, d.now)) {
            res.status(429).json({ error: 'too_many_attempts' });
            return;
        }
        const code = await d.stations.claimCode(claimHash(claim));
        if (!code) {
            await recordFailure(d.rate, key, d.now);
            res.status(404).json(NO_CLAIM);
            return;
        }
        res.status(200).json({ code });
        return;
    }
    if (action === 'claim') {
        const claim = typeof body?.claim === 'string' && CLAIM_RE.test(body.claim) ? body.claim : null;
        const hasStation = body?.station != null;
        const hasNew = body?.newStation != null;
        const station = hasStation ? asId(body.station) : null;
        const newName = hasNew ? cleanName(body.newStation) : '';
        if (!claim || hasStation === hasNew || (hasStation && !station) || (hasNew && !newName)) {
            res.status(400).json({ error: 'invalid_body', message: 'Pick a station or name a new one.' });
            return;
        }
        // A claim is 128 bits, but wrong ones are still throttled like logins.
        const key = rateLimitKey(getClientIp(req), `claim:${admin}`);
        if (await isRateLimited(d.rate, key, d.now)) {
            res.status(429).json({ error: 'too_many_attempts' });
            return;
        }
        const hash = claimHash(claim);
        // Checked first, so a dead QR never leaves an empty new station behind.
        if (!(await d.stations.claimCode(hash))) {
            await recordFailure(d.rate, key, d.now);
            res.status(404).json(NO_CLAIM);
            return;
        }
        let target;
        if (hasNew) {
            target = await d.stations.createStation(newName);
            if (!target) {
                res.status(409).json({ error: 'exists', message: 'A station with this name already exists.' });
                return;
            }
        } else {
            target = (await d.stations.listStations()).find((s) => s.id === station) ?? null;
            if (!target) {
                res.status(404).json({ error: 'no_station', message: 'This station no longer exists.' });
                return;
            }
        }
        const ok = await d.stations.approveClaim(hash, target.id, cleanName(body?.label) || null);
        if (!ok) {
            res.status(404).json(NO_CLAIM);
            return;
        }
        res.status(200).json({ ok: true, station: { id: target.id, name: target.name } });
        return;
    }
    if (action === 'move') {
        const watch = typeof body?.watch === 'string' && /^[0-9a-f]{16}$/.test(body.watch) ? body.watch : null;
        const station = body?.station === null ? null : asId(body?.station);
        if (!watch || (body?.station !== null && !station)) {
            res.status(400).json({ error: 'invalid_body' });
            return;
        }
        const ok = await d.stations.moveWatch(watch, station);
        res.status(ok ? 200 : 404).json(ok ? { ok: true } : { error: 'no_watch' });
        return;
    }
    res.status(404).json({ error: 'not_found' });
}

/** Testable handler: stores and clock are injected so it can run without a DB. */
export async function handleWatch(req, res, opts = {}) {
    const d = {
        state: opts.stateStore ?? neonStore,
        stations: opts.stationStore ?? neonStationStore,
        settings: opts.settingsStore ?? neonSettingsStore,
        rate: opts.rateStore ?? neonRateLimitStore,
        lookupUser: opts.lookupUser ?? getUserByUsername,
        now: opts.now ?? Date.now(),
    };
    const action = req.query?.a;
    try {
        if (!action && req.method === 'GET') return await watchRead(req, res, d);
        if (action === 'pair' && req.method === 'POST') return await watchPair(req, res, d);
        if (action) return await webAction(req, res, d, action);
        res.status(405).json({ error: 'Method not allowed' });
    } catch (err) {
        if (err instanceof PayloadTooLargeError) {
            res.status(413).json({ error: err.code, message: err.message });
            return;
        }
        console.error('/api/watch failed:', err);
        res.status(500).json({ error: 'Server error' });
    }
}

export default function handler(req, res) {
    return handleWatch(req, res);
}
