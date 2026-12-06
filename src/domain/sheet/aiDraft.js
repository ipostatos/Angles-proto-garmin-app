// AI draft ({parts:[{points:[{x,y}]}], labels:[{angle, od, edges:[{part, edge}]}]}, in a
// 1000x700 box) -> sheet editor state, fitted into the drawing area of the sheet.
import { canonicalEdge, catalogChips } from './editorModel.js';

const WELD = 14; // sheet units: corners closer than this are the same corner

/** Catalog rows -> chips with ids the server and the model use ("m36.2", "s18.4"). */
export function aiChips(rows) {
    return catalogChips(rows).map(c => ({ id: `${c.s ? 's' : 'm'}${c.v}`, v: c.v, s: c.s }));
}

export function draftToState(draft, chips) {
    const pts = draft.parts.flatMap(p => p.points);
    if (!pts.length) return { parts: [], labels: [] };
    const x0 = Math.min(...pts.map(q => q.x)), x1 = Math.max(...pts.map(q => q.x));
    const y0 = Math.min(...pts.map(q => q.y)), y1 = Math.max(...pts.map(q => q.y));
    const k = Math.min(1400 / ((x1 - x0) || 1), 760 / ((y1 - y0) || 1));
    const ox = 1000 - ((x0 + x1) / 2) * k, oy = 560 - ((y0 + y1) / 2) * k;

    const corners = [];
    const weld = (x, y) => {
        const hit = corners.find(c => Math.hypot(c[0] - x, c[1] - y) <= WELD);
        if (hit) return hit;
        const c = [Math.round(x), Math.round(y)];
        corners.push(c);
        return c;
    };
    const parts = draft.parts.map(p => {
        const poly = [];
        for (const q of p.points) {
            const c = weld(ox + q.x * k, oy + q.y * k);
            if (!poly.length || poly[poly.length - 1] !== c) poly.push(c);
        }
        if (poly.length > 1 && poly[0] === poly[poly.length - 1]) poly.pop();
        return poly;
    });
    // welding can shrink a part below a triangle: drop it and renumber
    const keep = new Map();
    const kept = [];
    parts.forEach((p, i) => { if (p.length >= 3) { keep.set(i, kept.length); kept.push(p.map(c => [c[0], c[1]])); } });

    const byId = new Map(chips.map(c => [c.id, c]));
    const taken = new Set();
    const labels = [];
    for (const l of draft.labels) {
        const chip = byId.get(l.angle);
        if (!chip) continue;
        const edges = [];
        for (const e of l.edges) {
            if (!keep.has(e.part)) continue;
            const pi = keep.get(e.part);
            const orig = parts[e.part];
            // the edge's corners in the kept polygon (welding may have removed points)
            const a = orig[e.edge % orig.length], b = orig[(e.edge + 1) % orig.length];
            const poly = kept[pi];
            const ai = poly.findIndex(c => c[0] === a[0] && c[1] === a[1]);
            if (ai < 0 || a === b) continue;
            const next = poly[(ai + 1) % poly.length];
            if (next[0] !== b[0] || next[1] !== b[1]) continue;
            const key = canonicalEdge(kept, `${pi}:${ai}`);
            if (taken.has(key) || edges.includes(key)) continue;
            taken.add(key);
            edges.push(key);
        }
        if (edges.length) labels.push({ v: chip.v, s: chip.s, od: !!l.od, at: null, edges });
    }
    return { parts: kept, labels };
}
