import OSIFONT_TABLE from './osifontWidths.json' with { type: 'json' };

// Text advance widths for the drawing sheet, in em. The generator lays out
// shelves, NOTES and the title from these numbers, so they must match the font
// the sheet is rendered with.

// Calibrated Arial Narrow table of the original drawing.py (kept so the port can
// be checked against the 39 sheets it drew).
function arialNarrowAdvance(ch) {
    if ('0123456789'.includes(ch)) return 0.457;
    if (",.:;'!|iIlj".includes(ch)) return 0.230;
    if (ch === '°') return 0.401;
    if ('()[]'.includes(ch)) return 0.274;
    if (ch === ' ') return 0.230;
    if ('MWmw@%'.includes(ch)) return 0.720;
    if ('ODGQC'.includes(ch)) return 0.605;
    if (ch !== ch.toLowerCase() && ch === ch.toUpperCase()) return 0.545;
    if ('frt'.includes(ch)) return 0.285;
    if ('-–—/'.includes(ch)) return 0.300;
    return 0.435;
}

export const ARIAL_NARROW = {
    family: "'Arial Narrow','Roboto Condensed','Segoe UI',Arial,sans-serif",
    width(s, fs, bold = true) {
        let w = 0;
        for (const ch of String(s)) w += arialNarrowAdvance(ch);
        return w * fs * (bold ? 1.0 : 0.96);
    },
};

// osifont (ISO 3098): advance widths read from the bundled WOFF by
// scripts/osifont-widths.mjs (the same numbers Chrome's measureText gives).
// The synthetic bold the browser draws keeps the same advances.

export const OSIFONT = {
    family: "osifont,'Arial Narrow',sans-serif",
    width(s, fs) {
        const t = OSIFONT_TABLE.widths;
        let w = 0;
        for (const ch of String(s)) w += t[ch] ?? t.__avg;
        return w * fs;
    },
};
