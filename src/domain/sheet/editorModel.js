// Editing model behind the admin sheet editor. Pure functions on a plain state:
//   { parts: [[[x,y],...],...], labels: [{ v, s, od, at|null, edges: ['pi:ei',...] }] }
// in sheet coordinates (2000x1414). `toSpec` turns it into a buildSheet spec.
import { ptInPoly, sameSegment, segProj } from './geometry.js';
import { W, H } from './constants.js';

export const GRID = 20;
export const SNAP = 24;          // sheet units: snap to an existing vertex
export const MAX_PARTS = 64;
export const MAX_POINTS = 64;
export const MAX_LABELS = 128;

export const emptyState = () => ({ parts: [], labels: [] });

const key = (pi, ei) => `${pi}:${ei}`;
const parseKey = k => k.split(':').map(Number);
export const edgeEnds = (parts, k) => {
    const [pi, ei] = parseKey(k);
    const poly = parts[pi];
    return poly ? [poly[ei], poly[(ei + 1) % poly.length]] : null;
};

export function allEdgeKeys(parts) {
    const out = [];
    parts.forEach((poly, pi) => poly.forEach((_, ei) => out.push(key(pi, ei))));
    return out;
}

/** The first edge (in part order) lying on the same segment: one key per drawn line. */
export function canonicalEdge(parts, k) {
    const ends = edgeEnds(parts, k);
    if (!ends) return k;
    for (const c of allEdgeKeys(parts)) {
        const [a, b] = edgeEnds(parts, c);
        if (sameSegment(a, b, ends[0], ends[1], 3)) return c;
    }
    return k;
}

/** Grid / vertex snapping for a new point. */
export function snapPoint(parts, p, extra = []) {
    let best = null;
    for (const q of [...parts.flat(), ...extra]) {
        const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
        if (d <= SNAP && (!best || d < best.d)) best = { d, q };
    }
    if (best) return [best.q[0], best.q[1]];
    const g = v => Math.round(v / GRID) * GRID;
    return [Math.min(W - 80, Math.max(80, g(p[0]))), Math.min(H - 80, Math.max(80, g(p[1])))];
}

export function nearestEdge(parts, p, maxDist) {
    let best = null;
    for (const k of allEdgeKeys(parts)) {
        const [a, b] = edgeEnds(parts, k);
        const { d } = segProj(p, a, b);
        if (d <= maxDist && (!best || d < best.d)) best = { d, k };
    }
    return best ? canonicalEdge(parts, best.k) : null;
}

export function partAt(parts, p) {
    for (let i = parts.length - 1; i >= 0; i--) if (ptInPoly(p, parts[i])) return i;
    return -1;
}

export function addPart(state, points) {
    if (points.length < 3 || state.parts.length >= MAX_PARTS) return state;
    return { ...state, parts: [...state.parts, points.slice(0, MAX_POINTS).map(p => [p[0], p[1]])] };
}

/** Remove a part; labels on its edges go, keys of later parts shift down. */
export function removePart(state, pi) {
    const parts = state.parts.filter((_, i) => i !== pi);
    const labels = state.labels.map(l => ({
        ...l,
        edges: l.edges.filter(k => parseKey(k)[0] !== pi).map(k => {
            const [p, e] = parseKey(k);
            return key(p > pi ? p - 1 : p, e);
        }),
    })).filter(l => l.edges.length);
    return { parts, labels };
}

/** Move every vertex at `from` (welded corners move together). */
export function moveVertex(state, from, to) {
    const same = q => Math.hypot(q[0] - from[0], q[1] - from[1]) < 0.5;
    return { ...state, parts: state.parts.map(poly => poly.map(q => (same(q) ? [to[0], to[1]] : q))) };
}

export function labelOnEdge(state, k) {
    return state.labels.find(l => l.edges.includes(k)) || null;
}

/** Put angle {v, s} (and od) on edge k; an edge carries at most one label. */
export function setEdgeAngle(state, k, { v, s, od = false }) {
    const labels = state.labels
        .map(l => ({ ...l, edges: l.edges.filter(e => e !== k) }))
        .filter(l => l.edges.length);
    if (labels.length >= MAX_LABELS) return state;
    labels.push({ v, s: !!s, od: !!od, at: null, edges: [k] });
    return { ...state, labels };
}

export function clearEdge(state, k) {
    return {
        ...state,
        labels: state.labels.map(l => ({ ...l, edges: l.edges.filter(e => e !== k) })).filter(l => l.edges.length),
    };
}

export function moveLabel(state, index, at) {
    return { ...state, labels: state.labels.map((l, i) => (i === index ? { ...l, at: [at[0], at[1]] } : l)) };
}

/** Where a label goes when nobody placed it: off the edge middle, outside the parts. */
export function autoLabelAt(parts, k) {
    const [a, b] = edgeEnds(parts, k);
    const mx = (a[0] + b[0]) / 2, my = (a[1] + b[1]) / 2;
    const len = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
    let nx = -(b[1] - a[1]) / len, ny = (b[0] - a[0]) / len;
    const inside = (sx, sy) => parts.some(poly => ptInPoly([mx + sx * 40, my + sy * 40], poly));
    if (inside(nx, ny) && !inside(-nx, -ny)) { nx = -nx; ny = -ny; }
    else if (inside(nx, ny) === inside(-nx, -ny) && ny > 0) { nx = -nx; ny = -ny; } // prefer up
    const at = [mx + nx * 110 + Math.sign(nx || 1) * 30, my + ny * 110];
    return [Math.min(W - 160, Math.max(160, at[0])), Math.min(H - 120, Math.max(120, at[1]))];
}

export function labelAt(parts, label) {
    return label.at || autoLabelAt(parts, label.edges[0]);
}

/** Catalog values of the hold, as chips: [{v, s, text}] high to low per saw. */
export function catalogChips(rows) {
    const seen = new Set(), out = [];
    for (const r of rows || []) {
        const v = Number(r.value), s = r.saw === 'stefan';
        const id = `${s ? 's' : 'm'}${v}`;
        if (!Number.isFinite(v) || seen.has(id)) continue;
        seen.add(id);
        out.push({ v, s });
    }
    return out.sort((x, y) => (x.s - y.s) || (y.v - x.v));
}

export function toSpec(state, { title, rows }) {
    const main = [], stefan = [];
    for (const c of catalogChips(rows)) (c.s ? stefan : main).push(c.v);
    return {
        title: String(title || ''),
        created_by: 'AVA Volumes',
        checked: 'catalog ✓',
        dwg_no: '',
        catalog: { main, stefan },
        parts: state.parts.map(poly => poly.map(p => [p[0], p[1]])),
        labels: state.labels.map(l => ({
            v: l.v, s: l.s, ...(l.od ? { od: true } : {}),
            at: labelAt(state.parts, l),
            to: l.edges.map(k => { const [a, b] = edgeEnds(state.parts, k); return [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2]; }),
        })),
    };
}

/** Open a saved spec (ours or one of the 39 drawn ones) in the editor. */
export function fromSpec(spec) {
    const parts = (spec?.parts || []).map(poly => poly.map(p => [+p[0], +p[1]]));
    const labels = [];
    for (const l of spec?.labels || []) {
        const edges = [];
        for (const t of l.to || []) {
            let best = null;
            for (const k of allEdgeKeys(parts)) {
                const [a, b] = edgeEnds(parts, k);
                const { d } = segProj(t, a, b);
                if (!best || d < best.d) best = { d, k };
            }
            if (best) { const c = canonicalEdge(parts, best.k); if (!edges.includes(c)) edges.push(c); }
        }
        if (edges.length) labels.push({ v: +l.v, s: !!l.s, od: !!l.od, at: l.at ? [+l.at[0], +l.at[1]] : null, edges });
    }
    return { parts, labels };
}

/** What still blocks saving: catalog values not on any edge, nothing drawn. */
export function problems(state, rows) {
    const out = [];
    if (!state.parts.length) out.push('Draw at least one part.');
    const missing = catalogChips(rows).filter(c => !state.labels.some(l => l.s === c.s && Math.abs(l.v - c.v) < 1e-6));
    if (missing.length) out.push(`Not on the drawing yet: ${missing.map(c => `${c.v}°${c.s ? ' (S)' : ''}`).join(', ')}`);
    return out;
}

const finite = n => Number.isFinite(n) && n >= -1000 && n <= 9000;
const point = p => Array.isArray(p) && p.length === 2 && p.every(finite);

/** Stored with the hold so the drawing can be opened again. Only plain numbers. */
export function validSheetSpec(spec) {
    if (!spec || typeof spec !== 'object') return false;
    const { parts, labels } = spec;
    if (!Array.isArray(parts) || !parts.length || parts.length > MAX_PARTS) return false;
    if (!parts.every(poly => Array.isArray(poly) && poly.length >= 3 && poly.length <= MAX_POINTS && poly.every(point))) return false;
    if (!Array.isArray(labels) || labels.length > MAX_LABELS) return false;
    return labels.every(l => l && Number.isFinite(l.v) && l.v >= 0 && l.v <= 90 && typeof l.s === 'boolean' &&
        (l.od === undefined || typeof l.od === 'boolean') && point(l.at) &&
        Array.isArray(l.to) && l.to.length >= 1 && l.to.length <= 32 && l.to.every(point));
}

/** The stored copy: geometry and angles only, nothing else from the spec. */
export function storedSpec(spec) {
    return {
        version: 1,
        parts: spec.parts.map(poly => poly.map(p => [Math.round(p[0] * 100) / 100, Math.round(p[1] * 100) / 100])),
        labels: spec.labels.map(l => ({
            v: l.v, s: !!l.s, ...(l.od ? { od: true } : {}),
            at: [Math.round(l.at[0] * 100) / 100, Math.round(l.at[1] * 100) / 100],
            to: l.to.map(t => [Math.round(t[0] * 100) / 100, Math.round(t[1] * 100) / 100]),
        })),
    };
}
