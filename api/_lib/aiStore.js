// AI settings in the `settings` table under key 'ai':
//   { enabled: boolean, key: { iv, tag, data, last4 } | null }
import { getSql } from './db.js';

let ensured = false;
async function ensure(sql) {
    if (ensured) return;
    await sql`
        CREATE TABLE IF NOT EXISTS settings (
            key        TEXT PRIMARY KEY,
            value      JSONB NOT NULL,
            updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
        )
    `;
    ensured = true;
}

export const neonAiStore = {
    async get() {
        const sql = getSql();
        await ensure(sql);
        const rows = await sql`SELECT value FROM settings WHERE key = 'ai'`;
        const v = rows[0]?.value || {};
        return { enabled: v.enabled === true, key: v.key && typeof v.key.data === 'string' ? v.key : null };
    },
    async set(value) {
        const sql = getSql();
        await ensure(sql);
        await sql`
            INSERT INTO settings (key, value) VALUES ('ai', ${JSON.stringify(value)}::jsonb)
            ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
        `;
    },
};
