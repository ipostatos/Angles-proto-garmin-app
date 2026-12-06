// Regenerates src/domain/sheet/osifontWidths.json from the bundled osifont WOFF:
// advance width / unitsPerEm for every character the sheet may print.
// Run: node scripts/osifont-widths.mjs
import { readFileSync, writeFileSync } from 'node:fs';
import { inflateSync } from 'node:zlib';

const woff = readFileSync(new URL('../src/assets/fonts/osifont-lgpl3fe.woff', import.meta.url));
const numTables = woff.readUInt16BE(12);
const tables = {};
for (let i = 0; i < numTables; i++) {
    const o = 44 + i * 20;
    const tag = woff.toString('latin1', o, o + 4);
    const off = woff.readUInt32BE(o + 4), comp = woff.readUInt32BE(o + 8), orig = woff.readUInt32BE(o + 12);
    const raw = woff.subarray(off, off + comp);
    tables[tag] = comp < orig ? inflateSync(raw) : raw;
}
const unitsPerEm = tables.head.readUInt16BE(18);
const numHMetrics = tables.hhea.readUInt16BE(34);
const hmtx = tables.hmtx;
const advance = gid => hmtx.readUInt16BE(4 * Math.min(gid, numHMetrics - 1));

// cmap: format 4 (BMP) subtable
const cmap = tables.cmap;
let sub = -1;
for (let i = 0, n = cmap.readUInt16BE(2); i < n; i++) {
    const off = cmap.readUInt32BE(4 + i * 8 + 4);
    if (cmap.readUInt16BE(off) === 4) { sub = off; break; }
}
if (sub < 0) throw new Error('no format 4 cmap');
const segX2 = cmap.readUInt16BE(sub + 6);
const ends = sub + 14, starts = ends + segX2 + 2, deltas = starts + segX2, ranges = deltas + segX2;
function glyph(code) {
    for (let s = 0; s < segX2 / 2; s++) {
        const end = cmap.readUInt16BE(ends + 2 * s);
        if (code > end) continue;
        const start = cmap.readUInt16BE(starts + 2 * s);
        if (code < start) return 0;
        const delta = cmap.readInt16BE(deltas + 2 * s), ro = cmap.readUInt16BE(ranges + 2 * s);
        if (!ro) return (code + delta) & 0xffff;
        const g = cmap.readUInt16BE(ranges + 2 * s + ro + 2 * (code - start));
        return g ? (g + delta) & 0xffff : 0;
    }
    return 0;
}

const chars = [];
for (let c = 32; c < 127; c++) chars.push(String.fromCharCode(c));
chars.push(...'ąćęłńóśźżĄĆĘŁŃÓŚŹŻäöüßÄÖÜéèàçñ°·—–✓×', ...'АБВГДЕЁЖЗИЙКЛМНОПРСТУФХЦЧШЩЪЫЬЭЮЯабвгдеёжзийклмнопрстуфхцчшщъыьэюя');
const t = {}, missing = [];
for (const ch of chars) {
    const g = glyph(ch.codePointAt(0));
    if (!g) { missing.push(ch); continue; }
    t[ch] = Math.round(advance(g) / unitsPerEm * 1000) / 1000;
}
const letters = [...'abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ'];
t.__avg = Math.round(letters.reduce((s, ch) => s + t[ch], 0) / letters.length * 1000) / 1000;
writeFileSync(new URL('../src/domain/sheet/osifontWidths.json', import.meta.url),
    JSON.stringify({ source: 'osifont-lgpl3fe.woff advance widths (scripts/osifont-widths.mjs)', missing: missing.join(''), widths: t }, null, 1) + '\n');
console.log('unitsPerEm', unitsPerEm, 'chars', Object.keys(t).length - 1, 'missing', missing.join(''), 'digit0', t['0'], 'deg', t['°'], 'avg', t.__avg);
