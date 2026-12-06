// The owner's Anthropic API key, encrypted at rest (AES-256-GCM). The
// encryption key is derived from SESSION_SECRET, so a database dump alone
// does not reveal the API key. The key never goes back to the browser:
// the admin sees only its last four characters.
import crypto from 'node:crypto';

const INFO = 'angles-ai-key-v1';

function derive(secret) {
    if (!secret) throw new Error('SESSION_SECRET is not set');
    return Buffer.from(crypto.hkdfSync('sha256', secret, Buffer.alloc(0), INFO, 32));
}

/** Rough shape check before we spend a request on it. */
export function looksLikeAnthropicKey(key) {
    return typeof key === 'string' && /^sk-ant-[A-Za-z0-9_-]{20,300}$/.test(key.trim());
}

export function sealKey(key, secret = process.env.SESSION_SECRET) {
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', derive(secret), iv);
    const data = Buffer.concat([cipher.update(key.trim(), 'utf8'), cipher.final()]);
    return {
        iv: iv.toString('base64'),
        tag: cipher.getAuthTag().toString('base64'),
        data: data.toString('base64'),
        last4: key.trim().slice(-4),
    };
}

/** The plain key, or null when it cannot be opened (e.g. SESSION_SECRET changed). */
export function openKey(sealed, secret = process.env.SESSION_SECRET) {
    try {
        const decipher = crypto.createDecipheriv('aes-256-gcm', derive(secret), Buffer.from(sealed.iv, 'base64'));
        decipher.setAuthTag(Buffer.from(sealed.tag, 'base64'));
        return Buffer.concat([decipher.update(Buffer.from(sealed.data, 'base64')), decipher.final()]).toString('utf8');
    } catch {
        return null;
    }
}
