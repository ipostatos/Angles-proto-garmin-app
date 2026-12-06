// Client for /api/ai: the owner's Anthropic key (kept encrypted on the server,
// never sent back) and AI drafts of a hold drawing from a photo.

async function request(method, op, body) {
    const res = await fetch(op ? `/api/ai?op=${op}` : '/api/ai', {
        method,
        headers: { 'content-type': 'application/json', accept: 'application/json' },
        credentials: 'same-origin',
        ...(body ? { body: JSON.stringify(body) } : {}),
    });
    let payload = null;
    try { payload = await res.json(); } catch { payload = null; }
    if (!res.ok) {
        const err = new Error(payload?.message || `Request failed (${res.status})`);
        err.status = res.status;
        err.code = payload?.error;
        throw err;
    }
    return payload;
}

/** { configured, last4, enabled, model, keyUnreadable } */
export const getAiStatus = () => request('GET');
export const saveAiKey = (key, currentPassword) => request('POST', 'key', { key, currentPassword });
export const forgetAiKey = (currentPassword) => request('POST', 'forget', { currentPassword });
export const setAiEnabled = (enabled) => request('POST', 'enabled', { enabled });
/** { parts, labels, usage } */
export const draftFromPhoto = ({ title, chips, image }) => request('POST', 'sketch', { title, chips, image });
