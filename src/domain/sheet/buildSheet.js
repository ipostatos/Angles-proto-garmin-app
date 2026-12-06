// AVA saw-angle drawing sheet generator: a spec (part outlines + angle labels)
// becomes the approved 2000x1414 sheet SVG (one frame, NOTES, title block
// without dates). Port of the drawing.py generator the owner approved; the
// layout rules, thresholds and numbers are the same.
//
// spec: { title, created_by?, checked?, dwg_no?, catalog?: {main, stefan},
//         parts: [[[x,y],...],...], labels: [{v, s, od?, at:[x,y], to:[[x,y],...]}],
//         auto_clean?, auto_frame?, auto_polish? }   (canvas 2000x1414, y down)
import {
    UnionFind, incidenceAngleDeg, ptInPoly, rectIntersects, round, sameSegment, segIntersects, segLen,
    segProj, segRectIntersects,
} from './geometry.js';
import { OSIFONT } from './textMetrics.js';

export const INK = '#111111';
const MUTED = '#555555';
export const STEF = '#C02820';
export const OD = '#157A3D';

import { W, H } from './constants.js';
export { W, H };
const L = 72, T = 72, R = W - 72, B = H - 72;
const TB_W = 710, TB_H = 224;
const TB_X = R - TB_W, TB_Y = B - TB_H;

const WELD_TOL = 4.5;
const TJUNCT_TOL = 3.5;
const ORTHO_SNAP_DEG = 2.5;
const MIN_LEADER_ANGLE = 22.0;
const MIN_CORNER_PAD = 16.0;

const fl = v => parseFloat(String(v).replace(',', '.'));
// "41.30" -> "41,3"
export const num = v => fl(v).toFixed(1).replace(/0$/, '').replace(/\.$/, '').replace('.', ',');
const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const f1 = x => x.toFixed(1);
const f2 = x => x.toFixed(2);
const deepCopy = o => JSON.parse(JSON.stringify(o));

function fitFontSize(m, s, maxW, maxFs, minFs = 24, bold = true) {
    let fs = maxFs;
    while (fs > minFs && m.width(s, fs, bold) > maxW) fs -= 1;
    return fs;
}

function wrapTokens(m, tokens, sep, maxW, fs, bold = true) {
    if (!tokens.length) return [];
    const lines = [];
    let cur = tokens[0];
    for (const tok of tokens.slice(1)) {
        const cand = cur + sep + tok;
        if (m.width(cand, fs, bold) <= maxW) cur = cand;
        else { lines.push(cur); cur = tok; }
    }
    lines.push(cur);
    return lines;
}

// ---- Stage 1: geometry conditioning -------------------------------------

function bindLabels(parts, labels) {
    return labels.map(lab => lab.to.map(t => {
        let best = null;
        parts.forEach((poly, pi) => {
            for (let ei = 0, n = poly.length; ei < n; ei++) {
                const { d, u } = segProj(t, poly[ei], poly[(ei + 1) % n]);
                if (best === null || d < best.d) best = { d, pi, ei, u };
            }
        });
        return [best.pi, best.ei, best.u];
    }));
}

function cleanGeometry(parts) {
    const pts = [], idx = [];
    for (const poly of parts) {
        idx.push(poly.map(p => { pts.push([+p[0], +p[1]]); return pts.length - 1; }));
    }
    const nv = pts.length;
    const stats = { welded: 0, ortho_snapped: 0, tjunctions: 0 };
    if (!nv) return { parts, stats };

    const weld = new UnionFind(nv);
    for (let i = 0; i < nv; i++) for (let j = i + 1; j < nv; j++)
        if (Math.hypot(pts[i][0] - pts[j][0], pts[i][1] - pts[j][1]) <= WELD_TOL) weld.union(i, j);
    const groups = new Map();
    for (let i = 0; i < nv; i++) { const r = weld.find(i); if (!groups.has(r)) groups.set(r, []); groups.get(r).push(i); }
    for (const g of groups.values()) {
        if (g.length < 2) continue;
        const mx = g.reduce((s, i) => s + pts[i][0], 0) / g.length;
        const my = g.reduce((s, i) => s + pts[i][1], 0) / g.length;
        for (const i of g) {
            if (Math.hypot(pts[i][0] - mx, pts[i][1] - my) > 0.05) stats.welded++;
            pts[i][0] = mx; pts[i][1] = my;
        }
    }

    const ux = new UnionFind(nv), uy = new UnionFind(nv);
    for (let i = 0; i < nv; i++) { const r = weld.find(i); ux.union(i, r); uy.union(i, r); }
    for (const row of idx) {
        for (let ei = 0, n = row.length; ei < n; ei++) {
            const u = row[ei], v = row[(ei + 1) % n];
            const dx = Math.abs(pts[v][0] - pts[u][0]), dy = Math.abs(pts[v][1] - pts[u][1]);
            if (Math.hypot(dx, dy) < 12) continue;
            const degH = Math.atan2(dy, dx) * 180 / Math.PI, degV = Math.atan2(dx, dy) * 180 / Math.PI;
            if (degH > 0.01 && degH <= ORTHO_SNAP_DEG) { uy.union(u, v); stats.ortho_snapped++; }
            else if (degH <= 0.01) uy.union(u, v);
            else if (degV > 0.01 && degV <= ORTHO_SNAP_DEG) { ux.union(u, v); stats.ortho_snapped++; }
            else if (degV <= 0.01) ux.union(u, v);
        }
    }
    const collect = uf => {
        const m = new Map();
        for (let i = 0; i < nv; i++) { const r = uf.find(i); if (!m.has(r)) m.set(r, []); m.get(r).push(i); }
        return m.values();
    };
    for (const g of collect(ux)) if (g.length > 1) { const mx = g.reduce((s, i) => s + pts[i][0], 0) / g.length; for (const i of g) pts[i][0] = mx; }
    for (const g of collect(uy)) if (g.length > 1) { const my = g.reduce((s, i) => s + pts[i][1], 0) / g.length; for (const i of g) pts[i][1] = my; }

    idx.forEach((row, pi) => {
        for (const vid of row) {
            const p = pts[vid];
            outer: for (let pj = 0; pj < idx.length; pj++) {
                if (pj === pi) continue;
                const row2 = idx[pj];
                for (let ei = 0, n2 = row2.length; ei < n2; ei++) {
                    const { d, q, u } = segProj(p, pts[row2[ei]], pts[row2[(ei + 1) % n2]]);
                    if (u > 0.02 && u < 0.98 && d > 0.05 && d <= TJUNCT_TOL) {
                        pts[vid][0] = q[0]; pts[vid][1] = q[1];
                        stats.tjunctions++;
                        // drawing.py breaks only the inner loop and keeps scanning other parts
                        continue outer;
                    }
                }
            }
        }
    });
    return { parts: idx.map(row => row.map(v => [round(pts[v][0], 2), round(pts[v][1], 2)])), stats };
}

// ---- Stage 2: NOTES layout ------------------------------------------------

function notesLayout(spec, m) {
    const cat = spec.catalog || {};
    const desc = a => [...new Set(a.map(fl))].sort((x, y) => y - x);
    const mainVals = desc(cat.main ?? spec.labels.filter(l => !l.s).map(l => l.v));
    const stefVals = desc(cat.stefan ?? spec.labels.filter(l => l.s).map(l => l.v));
    const odVals = desc(spec.labels.filter(l => l.od).map(l => l.v));
    const maxW = (TB_X - 44) - (L + 84);
    const wrap = vals => wrapTokens(m, vals.map(v => num(v) + '°'), '  ·  ', maxW, 25, true);
    const mainLines = wrap(mainVals), stefLines = wrap(stefVals), odLines = wrap(odVals);
    const items = [
        { num: '1.', swatch: [INK, 2.8], color: INK, head: 'MAIN — panel flat on main clamping beam.', vals: mainLines.length ? mainLines : ['—'], inlineNone: false },
        { num: '2.', swatch: [STEF, 4.2], color: STEF, head: '(S) STEFAN — panel upright on second beam. Marked red.', vals: stefLines, inlineNone: stefLines.length === 0 },
    ];
    if (odVals.length) items.push({ num: '3.', swatch: [OD, 4.2], color: OD, head: '(OD) REVERSE — cut from opposite side. Marked green.', vals: odLines, inlineNone: false });
    items.push({ num: `${items.length + 1}.`, swatch: null, color: MUTED, head: 'Schematic, not to scale (NTS). Angles listed high to low, matching app.', vals: [], inlineNone: false });
    const rowHeights = items.map(it => (it.vals.length ? 30 + it.vals.length * 30 + 10 : 34));
    const headerH = 38;
    const topY = B - 22 - (headerH + rowHeights.reduce((a, b) => a + b, 0));
    return { topY, headerH, items, rowHeights, bbox: [L + 20, topY - 14, TB_X - 28, B - 12] };
}

// ---- Stage 3: callouts, framing, leaders -----------------------------------

function labelMetrics(m, lab) {
    const st = !!lab.s, od = !!lab.od;
    const col = od ? OD : st ? STEF : INK;
    const mk = od ? 'ag' : st ? 'ar' : 'ak';
    const sfx = [['(S)', st], ['(OD)', od]].filter(([, on]) => on).map(([t]) => t).join(' ');
    const fs = 34, sfs = 22;
    const txt = `${num(lab.v)}°`;
    const mainW = m.width(txt, fs, true);
    const sfxW = sfx ? m.width(sfx, sfs, false) : 0;
    const gap = sfx ? 6 : 0, padX = 9;
    const w = mainW + gap + sfxW + 2 * padX;
    const x = +lab.at[0], y = +lab.at[1];
    const x0 = x - w / 2, x1 = x + w / 2, sy = y + 8;
    return { txt, sfx, col, mk, fs, sfs, padX, gap, mainW, w, x, y, x0, x1, sy, bbox: [x0 - 2, y - fs * 0.86, x1 + 2, sy + 4] };
}

function autoFrame(m, parts, labels, notesBbox) {
    if (!parts.length) return { parts, labels, shift: [0, 0, 1] };
    const xs = [], ys = [];
    let leftMax = -1e9, rightMax = -1e9;
    const split = TB_X - 24;
    for (const poly of parts) for (const [px, py] of poly) {
        xs.push(px); ys.push(py);
        if (px < split) leftMax = Math.max(leftMax, py); else rightMax = Math.max(rightMax, py);
    }
    for (const lab of labels) {
        const [bx0, by0, bx1, by1] = labelMetrics(m, lab).bbox;
        xs.push(bx0, bx1); ys.push(by0, by1);
        if (bx0 < split) leftMax = Math.max(leftMax, by1);
        if (bx1 >= split) rightMax = Math.max(rightMax, by1);
    }
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    const vx0 = L + 48, vx1 = R - 48, vy0 = T + 48;
    const notesLimit = notesBbox[1] - 26, tbLimit = TB_Y - 26;
    let scale = Math.min(1, (vx1 - vx0) / Math.max(1, maxX - minX));
    if (leftMax > -1e8) scale = Math.min(scale, (notesLimit - vy0) / Math.max(1, leftMax - minY));
    if (rightMax > -1e8) scale = Math.min(scale, (tbLimit - vy0) / Math.max(1, rightMax - minY));
    if (scale > 0.995) scale = 1;
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2;
    const tx = x => cx + (x - cx) * scale, ty = y => cy + (y - cy) * scale;
    const sMinX = tx(minX), sMaxX = tx(maxX), sMinY = ty(minY), sMaxY = ty(maxY);
    let dx = (vx0 + vx1) / 2 - (sMinX + sMaxX) / 2;
    dx = Math.max(vx0 - sMinX, Math.min(vx1 - sMaxX, dx));
    let newLeft = -1e9, newRight = -1e9;
    for (const poly of parts) for (const [px, py] of poly) {
        const nx = tx(px) + dx, ny = ty(py);
        if (nx < split) newLeft = Math.max(newLeft, ny); else newRight = Math.max(newRight, ny);
    }
    for (const lab of labels) {
        const b = labelMetrics(m, lab).bbox;
        const bx0 = tx(b[0]) + dx, bx1 = tx(b[2]) + dx, by1 = ty(b[3]);
        if (bx0 < split) newLeft = Math.max(newLeft, by1);
        if (bx1 >= split) newRight = Math.max(newRight, by1);
    }
    const maxDy = Math.min(newLeft > -1e8 ? notesLimit - newLeft : 1e9, newRight > -1e8 ? tbLimit - newRight : 1e9, (B - 48) - sMaxY);
    const minDy = vy0 - sMinY;
    const desiredCy = vy0 + (Math.min(notesLimit, tbLimit) - vy0) * 0.49;
    let dy = desiredCy - (sMinY + sMaxY) / 2;
    dy = minDy <= maxDy ? Math.max(minDy, Math.min(maxDy, dy)) : minDy;
    if (Math.abs(dx) < 2 && Math.abs(dy) < 2 && scale === 1) return { parts, labels, shift: [0, 0, 1] };
    const newParts = parts.map(poly => poly.map(([px, py]) => [round(tx(px) + dx, 2), round(ty(py) + dy, 2)]));
    const newLabels = labels.map(lab => ({
        ...deepCopy(lab),
        at: [round(tx(lab.at[0]) + dx, 2), round(ty(lab.at[1]) + dy, 2)],
        to: lab.to.map(t => [round(tx(t[0]) + dx, 2), round(ty(t[1]) + dy, 2)]),
    }));
    return { parts: newParts, labels: newLabels, shift: [round(dx, 1), round(dy, 1), round(scale, 4)] };
}

const keyOf = (pi, ei) => `${pi}:${ei}`;

function chooseShelfEnd(mt, q, targetKey, allEdges) {
    const { x0, x1, sy } = mt;
    const textRect = [mt.x0 + 2, mt.y - mt.fs * 0.85, mt.x1 - 2, mt.sy - 2];
    const target = allEdges.find(e => keyOf(e[0], e[1]) === targetKey);
    const ta = target?.[2], tb = target?.[3];
    let bestEx = x0, bestScore = 1e18;
    for (const ex of [x0, x1]) {
        const start = [ex, sy];
        let score = 0.12 * Math.hypot(q[0] - ex, q[1] - sy);
        const pMid = [ex + 0.04 * (q[0] - ex), sy + 0.04 * (q[1] - sy)];
        const qIn = [ex + 0.96 * (q[0] - ex), sy + 0.96 * (q[1] - sy)];
        if (segRectIntersects(pMid, qIn, textRect)) score += 1200;
        if (q[1] < sy - 4 && ((ex === x1 && q[0] < x1 - 4) || (ex === x0 && q[0] > x0 + 4))) score += 600;
        let crossings = 0;
        for (const [pi, ei, a, b] of allEdges) {
            if (keyOf(pi, ei) === targetKey) continue;
            if (ta && sameSegment(a, b, ta, tb)) continue;
            if (segIntersects(start, qIn, a, b)) crossings++;
        }
        score += crossings * 220;
        if (ta) {
            const inc = incidenceAngleDeg(start, q, ta, tb);
            if (inc < MIN_LEADER_ANGLE) score += (MIN_LEADER_ANGLE - inc) * 18;
        }
        if (score < bestScore) { bestScore = score; bestEx = ex; }
    }
    return bestEx;
}

function routeLabel(m, lab, bindings, parts, allEdges) {
    const mt = labelMetrics(m, lab);
    const sy = mt.sy;
    const leaders = bindings.map(([pi, ei], ti) => {
        const q = [lab.to[ti][0], lab.to[ti][1]];
        const ex = chooseShelfEnd(mt, q, keyOf(pi, ei), allEdges);
        const start = [ex, sy];
        const a = parts[pi][ei], b = parts[pi][(ei + 1) % parts[pi].length];
        const inc = incidenceAngleDeg(start, q, a, b);
        const qIn = [ex + 0.96 * (q[0] - ex), sy + 0.96 * (q[1] - sy)];
        let crossesOutline = false;
        for (const [pi2, ei2, c, d] of allEdges) {
            if ((pi2 === pi && ei2 === ei) || sameSegment(a, b, c, d)) continue;
            if (segIntersects(start, qIn, c, d)) { crossesOutline = true; break; }
        }
        return { start, end: q, targetKey: keyOf(pi, ei), inc, crossesOutline };
    });
    return { lab, m: mt, leaders };
}

function labelPenalty(item, idx, routed, parts, allEdges, notesRect, tbRect, origInside = false) {
    const mt = item.m, r1 = mt.bbox;
    let pen = 0, hard = false;
    if (r1[0] < L + 16 || r1[2] > R - 16 || r1[1] < T + 16 || r1[3] > B - 16) { pen += 5000; hard = true; }
    if (rectIntersects(r1, notesRect, 8)) { pen += 5000; hard = true; }
    if (rectIntersects(r1, tbRect, 8)) { pen += 5000; hard = true; }
    const core = [r1[0] + 3, r1[1] + 3, r1[2] - 3, r1[3] - 3];
    if (allEdges.some(([, , a, b]) => segRectIntersects(a, b, core))) { pen += 3500; hard = true; }
    if (!origInside && parts.some(poly => ptInPoly([mt.x, mt.y - 8], poly))) pen += 1800;
    routed.forEach((other, j) => {
        if (j !== idx && rectIntersects(r1, other.m.bbox, 6)) { pen += 4000; hard = true; }
    });
    for (const ld of item.leaders) {
        const [sx, sy0] = ld.start, [qx, qy] = ld.end;
        if (ld.inc < MIN_LEADER_ANGLE + 2) {
            pen += 55 * (MIN_LEADER_ANGLE + 4 - ld.inc);
            if (ld.inc < MIN_LEADER_ANGLE) hard = true;
        }
        if (qy < sy0 - 8 && mt.x0 + 6 < qx && qx < mt.x1 - 6) { pen += 2200; hard = true; }
        if (ld.crossesOutline) pen += 600;
        routed.forEach((other, j) => {
            if (j === idx) return;
            for (const old of other.leaders) {
                if (segIntersects([sx, sy0], [qx, qy], old.start, old.end)) { pen += 2600; hard = true; break; }
            }
        });
        if (Math.hypot(qx - sx, qy - sy0) < 26) pen += 400;
    }
    return { pen, hard };
}

function polishLabels(m, routed, bindings, parts, allEdges, notes) {
    const tbRect = [TB_X - 8, TB_Y - 8, R, B];
    const offsets = [];
    for (const rad of [22, 42, 65, 92, 125, 165]) for (let k = 0; k < 16; k++) {
        const ang = 2 * Math.PI * k / 16;
        offsets.push([round(rad * Math.cos(ang), 1), round(rad * Math.sin(ang), 1)]);
    }
    let nudged = 0;
    for (let pass = 0; pass < 2; pass++) {
        let changed = false;
        for (let i = 0; i < routed.length; i++) {
            const item = routed[i];
            const origInside = parts.some(poly => ptInPoly([item.m.x, item.m.y - 8], poly));
            const base = labelPenalty(item, i, routed, parts, allEdges, notes.bbox, tbRect, origInside);
            if (!base.hard) continue;
            const origAt = [...item.lab.at];
            let bestItem = item, bestScore = base.pen;
            for (const [dx, dy] of offsets) {
                const cand = { ...deepCopy(item.lab), at: [origAt[0] + dx, origAt[1] + dy] };
                const ci = routeLabel(m, cand, bindings[i], parts, allEdges);
                const score = labelPenalty(ci, i, routed, parts, allEdges, notes.bbox, tbRect, origInside).pen + 0.55 * Math.hypot(dx, dy);
                if (score < bestScore - 5) { bestScore = score; bestItem = ci; }
            }
            if (bestItem !== item) { routed[i] = bestItem; nudged++; changed = true; }
        }
        if (!changed) break;
    }
    return nudged;
}

function prepare(spec, m) {
    const origParts = spec.parts.map(poly => poly.map(p => [+p[0], +p[1]]));
    let labels = deepCopy(spec.labels);
    const bindings = bindLabels(origParts, labels);
    let parts = origParts, stats = { welded: 0, ortho_snapped: 0, tjunctions: 0 };
    if (spec.auto_clean !== false) ({ parts, stats } = cleanGeometry(origParts));
    const notes = notesLayout(spec, m);
    labels.forEach((lab, li) => {
        lab.to = bindings[li].map(([pi, ei, u]) => {
            const poly = parts[pi], a = poly[ei], b = poly[(ei + 1) % poly.length];
            const len = segLen(a, b);
            let uc;
            if (len >= 55) { const pad = Math.min(0.18, MIN_CORNER_PAD / len); uc = Math.max(pad, Math.min(1 - pad, u)); }
            else if (len >= 15) uc = Math.max(0.25, Math.min(0.75, u));
            else uc = 0.5;
            return [a[0] + uc * (b[0] - a[0]), a[1] + uc * (b[1] - a[1])];
        });
    });
    let shift = [0, 0, 1];
    if (spec.auto_frame !== false) ({ parts, labels, shift } = autoFrame(m, parts, labels, notes.bbox));

    const allEdges = [];
    parts.forEach((poly, pi) => { for (let ei = 0, n = poly.length; ei < n; ei++) allEdges.push([pi, ei, poly[ei], poly[(ei + 1) % n]]); });
    const marks = new Map();
    const routed = labels.map((lab, li) => {
        for (const [pi, ei] of bindings[li]) {
            const mark = lab.od ? 'od' : lab.s ? 's' : '';
            if (!mark) continue;
            const prev = marks.get(keyOf(pi, ei)) || '';
            marks.set(keyOf(pi, ei), prev === 'od' || mark === 'od' ? 'od' : 's');
        }
        return routeLabel(m, lab, bindings[li], parts, allEdges);
    });
    const colored = [...marks.entries()].map(([k, mark]) => {
        const [pi, ei] = k.split(':').map(Number);
        return [parts[pi][ei], parts[pi][(ei + 1) % parts[pi].length], mark];
    });
    for (const [pi, ei, a, b] of allEdges) {
        if (marks.has(keyOf(pi, ei))) continue;
        const hit = colored.find(([ca, cb]) => sameSegment(a, b, ca, cb));
        if (hit) marks.set(keyOf(pi, ei), hit[2]);
    }
    stats.labels_polished = spec.auto_polish !== false ? polishLabels(m, routed, bindings, parts, allEdges, notes) : 0;
    const qa = runQa(parts, allEdges, routed, notes, stats, shift);
    return { parts, allEdges, marks, routed, notes, qa };
}

function runQa(parts, allEdges, routed, notes, stats, shift) {
    const grazing = [], crossEdges = [], crossLeaders = [], labelHits = [], obstacles = [], all = [];
    for (const item of routed) {
        const v = `${num(item.lab.v)}°`;
        for (const ld of item.leaders) {
            all.push([v, ld]);
            if (ld.inc < MIN_LEADER_ANGLE) grazing.push(`${v} (${ld.inc.toFixed(1)}°)`);
            if (ld.crossesOutline) crossEdges.push(v);
            const [, sy0] = ld.start, [qx, qy] = ld.end;
            if (qy < sy0 - 8 && item.m.x0 + 6 < qx && qx < item.m.x1 - 6) obstacles.push(`${v} leader over text`);
        }
    }
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
        const l1 = all[i][1], l2 = all[j][1];
        if (segIntersects(l1.start, l1.end, l2.start, l2.end)) crossLeaders.push(`${all[i][0]}×${all[j][0]}`);
    }
    const tbRect = [TB_X - 8, TB_Y - 8, R, B];
    routed.forEach((it1, i) => {
        const r1 = it1.m.bbox, v1 = `${num(it1.lab.v)}°`;
        if (r1[0] < L + 12 || r1[2] > R - 12 || r1[1] < T + 12 || r1[3] > B - 12) obstacles.push(`${v1} near frame`);
        if (rectIntersects(r1, notes.bbox)) obstacles.push(`${v1} hits NOTES`);
        if (rectIntersects(r1, tbRect)) obstacles.push(`${v1} hits TitleBlock`);
        for (let j = i + 1; j < routed.length; j++) {
            if (rectIntersects(r1, routed[j].m.bbox, 2)) labelHits.push(`${v1}↔${num(routed[j].lab.v)}°`);
        }
        const core = [r1[0] + 4, r1[1] + 4, r1[2] - 4, r1[3] - 4];
        if (allEdges.some(([, , a, b]) => segRectIntersects(a, b, core))) obstacles.push(`${v1} crosses edge`);
    });
    const warnings = [];
    if (grazing.length) warnings.push(`grazing leaders (<${MIN_LEADER_ANGLE}°): ${grazing.join(', ')}`);
    if (crossLeaders.length) warnings.push(`crossing leaders: ${crossLeaders.join(', ')}`);
    if (labelHits.length) warnings.push(`label overlaps: ${labelHits.join(', ')}`);
    if (obstacles.length) warnings.push(`layout collisions: ${obstacles.join(', ')}`);
    return { warnings, stats, shift, parts: parts.length };
}

/** Catalog vs drawing: which values are only on one side (per saw). */
export function checkCatalog(spec) {
    const cat = spec.catalog;
    if (!cat) return { ok: true, main: { extra: [], missing: [] }, stefan: { extra: [], missing: [] } };
    const set = a => new Set(a.map(v => round(fl(v), 1)));
    const res = {};
    for (const [name, isS] of [['main', false], ['stefan', true]]) {
        const got = set(spec.labels.filter(l => !!l.s === isS).map(l => l.v));
        const want = set(cat[name] || []);
        res[name] = {
            extra: [...got].filter(v => !want.has(v)).sort((a, b) => a - b),
            missing: [...want].filter(v => !got.has(v)).sort((a, b) => a - b),
        };
    }
    res.ok = !res.main.extra.length && !res.main.missing.length && !res.stefan.extra.length && !res.stefan.missing.length;
    return res;
}

/**
 * Build the sheet SVG. options.metrics picks the font metrics (osifont by
 * default); options.fontDataUrl embeds the font so the SVG renders the same
 * as an <img> or on a canvas, where page fonts are not available.
 */
export function buildSheet(spec, options = {}) {
    const m = options.metrics || OSIFONT;
    const st = prepare(spec, m);
    const { allEdges, marks, routed, notes } = st;
    const o = [
        `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${esc(m.family)}" fill="${INK}">`,
        '<defs>',
    ];
    if (options.fontDataUrl) o.push(`<style>@font-face{font-family:osifont;src:url(${options.fontDataUrl}) format("woff")}</style>`);
    for (const [id, c] of [['ak', INK], ['ar', STEF], ['ag', OD]]) {
        o.push(`<marker id="${id}" viewBox="0 0 16 5" refX="15.5" refY="2.5" markerWidth="16" markerHeight="5" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,0 L16,2.5 L0,5 Z" fill="${c}"/></marker>`);
    }
    o.push('</defs>', `<rect width="${W}" height="${H}" fill="#FFFFFF"/>`);

    // Single frame, zone ticks and labels just outside it (owner decision 06.12.2026).
    o.push('<g id="sheet-frame" shape-rendering="crispEdges">');
    o.push(`<rect x="${L}" y="${T}" width="${R - L}" height="${B - T}" fill="none" stroke="${INK}" stroke-width="2.2"/>`);
    for (let i = 1; i < 8; i++) {
        const x0 = f1(L + (R - L) * i / 8);
        o.push(`<line x1="${x0}" y1="${T - 10}" x2="${x0}" y2="${T}" stroke="#444444" stroke-width="1"/>`);
        o.push(`<line x1="${x0}" y1="${B}" x2="${x0}" y2="${B + 10}" stroke="#444444" stroke-width="1"/>`);
    }
    for (let j = 1; j < 6; j++) {
        const y0 = f1(T + (B - T) * j / 6);
        o.push(`<line x1="${L - 10}" y1="${y0}" x2="${L}" y2="${y0}" stroke="#444444" stroke-width="1"/>`);
        o.push(`<line x1="${R}" y1="${y0}" x2="${R + 10}" y2="${y0}" stroke="#444444" stroke-width="1"/>`);
    }
    o.push('</g>', '<g id="zone-labels" fill="#333333" font-size="18" font-weight="600" text-anchor="middle">');
    for (let i = 0; i < 8; i++) {
        const xm = f1(L + (R - L) * (i + 0.5) / 8);
        o.push(`<text x="${xm}" y="${T - 11}">${i + 1}</text>`, `<text x="${xm}" y="${B + 25}">${i + 1}</text>`);
    }
    for (let j = 0; j < 6; j++) {
        const ym = f1(T + (B - T) * (j + 0.5) / 6 + 6);
        o.push(`<text x="${f1(L - 18)}" y="${ym}">${'ABCDEF'[j]}</text>`, `<text x="${f1(R + 18)}" y="${ym}">${'ABCDEF'[j]}</text>`);
    }
    o.push('</g>');

    o.push('<g id="part-fills">');
    for (const poly of st.parts) o.push(`<polygon points="${poly.map(([x, y]) => `${f2(x)},${f2(y)}`).join(' ')}" fill="#FFFFFF" stroke="none"/>`);
    o.push('</g>');

    const mainDrawn = [], colDrawn = [];
    for (const [pi, ei, a, b] of allEdges) {
        const mark = marks.get(keyOf(pi, ei)) || '';
        if (mark) { if (!colDrawn.some(([ca, cb]) => sameSegment(a, b, ca, cb))) colDrawn.push([a, b, mark]); }
        else if (!mainDrawn.some(([ma, mb]) => sameSegment(a, b, ma, mb))) mainDrawn.push([a, b]);
    }
    const line = ([ax, ay], [bx, by], extra = '') => `<line x1="${f2(ax)}" y1="${f2(ay)}" x2="${f2(bx)}" y2="${f2(by)}"${extra}/>`;
    o.push(`<g id="edges-main" stroke="${INK}" stroke-width="2.8" stroke-linecap="round" stroke-linejoin="round">`);
    for (const [a, b] of mainDrawn) o.push(line(a, b));
    o.push('</g>');
    if (colDrawn.length) {
        o.push('<g id="edges-special" stroke-width="4.2" stroke-linecap="round" stroke-linejoin="round">');
        for (const [a, b, mark] of colDrawn) o.push(line(a, b, ` stroke="${mark === 'od' ? OD : STEF}"`));
        o.push('</g>');
    }

    o.push('<g id="callouts">');
    for (const item of routed) {
        const mt = item.m, { col, mk, x0, x1, sy } = mt;
        for (const ld of item.leaders) {
            if (!ld.crossesOutline) continue;
            const [sx, sy0] = ld.start, [qx, qy] = ld.end;
            const len = Math.hypot(qx - sx, qy - sy0);
            if (len <= 24) continue;
            const t = (len - 16) / len;
            o.push(`<line x1="${f1(sx)}" y1="${f1(sy0)}" x2="${f1(sx + (qx - sx) * t)}" y2="${f1(sy0 + (qy - sy0) * t)}" stroke="#FFFFFF" stroke-width="4.4" stroke-opacity="0.88" stroke-linecap="round"/>`);
        }
        if (item.leaders.length === 1) {
            const ld = item.leaders[0], ex = ld.start[0];
            const far = Math.abs(ex - x0) < 1e-3 ? x1 : x0;
            o.push(`<polyline points="${f1(far)},${f1(sy)} ${f1(ex)},${f1(sy)} ${f1(ld.end[0])},${f1(ld.end[1])}" fill="none" stroke="${col}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" marker-end="url(#${mk})"/>`);
        } else {
            o.push(`<line x1="${f1(x0)}" y1="${f1(sy)}" x2="${f1(x1)}" y2="${f1(sy)}" stroke="${col}" stroke-width="1.5" stroke-linecap="round"/>`);
            for (const ld of item.leaders) {
                o.push(`<line x1="${f1(ld.start[0])}" y1="${f1(ld.start[1])}" x2="${f1(ld.end[0])}" y2="${f1(ld.end[1])}" stroke="${col}" stroke-width="1.5" stroke-linecap="round" marker-end="url(#${mk})"/>`);
            }
        }
        const inner = mt.sfx
            ? `<tspan font-weight="700">${esc(mt.txt)}</tspan><tspan font-size="${mt.sfs}" font-weight="600" dx="${mt.gap}">${esc(mt.sfx)}</tspan>`
            : `<tspan font-weight="700">${esc(mt.txt)}</tspan>`;
        o.push(`<text x="${f1(x0 + mt.padX)}" y="${f1(mt.y)}" font-size="${mt.fs}" fill="${col}">${inner}</text>`);
    }
    o.push('</g>');

    o.push('<g id="notes">');
    const ny = notes.topY, nx = L + 28;
    o.push(`<text x="${nx}" y="${ny + 18}" font-size="18" font-weight="700" letter-spacing="2.2" fill="${INK}">NOTES</text>`);
    o.push(`<line x1="${nx}" y1="${ny + 26}" x2="${TB_X - 44}" y2="${ny + 26}" stroke="#D0D4D9" stroke-width="1.2" shape-rendering="crispEdges"/>`);
    o.push(`<line x1="${nx}" y1="${ny + 26}" x2="${nx + 72}" y2="${ny + 26}" stroke="${INK}" stroke-width="2.2" shape-rendering="crispEdges"/>`);
    let cur = ny + notes.headerH;
    notes.items.forEach((it, idx) => {
        const ty = cur + 20;
        o.push(`<text x="${nx}" y="${ty}" font-size="22" font-weight="600" fill="#444444">${it.num}</text>`);
        let hx = nx + 30;
        if (it.swatch) {
            o.push(`<line x1="${hx}" y1="${ty - 7}" x2="${hx + 24}" y2="${ty - 7}" stroke="${it.swatch[0]}" stroke-width="${it.swatch[1]}" stroke-linecap="round"/>`);
            hx += 34;
        }
        if (it.inlineNone) {
            o.push(`<text x="${hx}" y="${ty}" font-size="22" fill="${it.color}">${esc(it.head)}<tspan fill="#777777" font-weight="600" dx="10">— None</tspan></text>`);
        } else {
            o.push(`<text x="${hx}" y="${ty}" font-size="22" fill="${it.color}">${esc(it.head)}</text>`);
            it.vals.forEach((v, i) => o.push(`<text x="${hx}" y="${ty + 30 + i * 30}" font-size="25" font-weight="700" fill="${it.color}">${esc(v)}</text>`));
        }
        cur += notes.rowHeights[idx];
    });
    o.push('</g>');

    // Title block, no dates (owner decision 06.12.2026).
    o.push('<g id="title-block">');
    o.push(`<rect x="${TB_X}" y="${TB_Y}" width="${TB_W}" height="${TB_H}" fill="#FFFFFF" stroke="${INK}" stroke-width="2.2" shape-rendering="crispEdges"/>`);
    const c1 = TB_X + 235, c2 = TB_X + 475, r1 = TB_Y + 54, r2 = TB_Y + 108, r3 = TB_Y + 166;
    o.push('<g shape-rendering="crispEdges">');
    o.push(`<line x1="${c1}" y1="${TB_Y}" x2="${c1}" y2="${r1}" stroke="#333333" stroke-width="1"/>`);
    o.push(`<line x1="${c2}" y1="${TB_Y}" x2="${c2}" y2="${TB_Y + TB_H}" stroke="#333333" stroke-width="1.2"/>`);
    o.push(`<line x1="${TB_X}" y1="${r1}" x2="${TB_X + TB_W}" y2="${r1}" stroke="${INK}" stroke-width="1.8"/>`);
    o.push(`<line x1="${c2}" y1="${r2}" x2="${TB_X + TB_W}" y2="${r2}" stroke="#333333" stroke-width="1"/>`);
    o.push(`<line x1="${c2}" y1="${r3}" x2="${TB_X + TB_W}" y2="${r3}" stroke="#333333" stroke-width="1"/>`);
    o.push('</g>');
    const cell = (x, y, lab, val) => {
        o.push(`<text x="${x + 11}" y="${y + 16}" font-size="12" font-weight="700" letter-spacing="0.9" fill="#666666">${lab}</text>`);
        if (val === 'catalog ✓') o.push(`<text x="${x + 11}" y="${y + 43}" font-size="22" font-weight="600" fill="${INK}">catalog <tspan fill="${OD}" font-weight="700">✓</tspan></text>`);
        else o.push(`<text x="${x + 11}" y="${y + 43}" font-size="22" font-weight="600" fill="${INK}">${esc(val || '—')}</text>`);
    };
    cell(TB_X, TB_Y, 'CREATED BY', spec.created_by || 'AVA Volumes');
    cell(c1, TB_Y, 'CHECKED', spec.checked || '—');
    cell(c2, TB_Y, 'SCALE', 'NTS');
    cell(c2, r1, 'PARTS', String(st.parts.length));
    cell(c2, r2, 'DWG NO.', spec.dwg_no || '—');
    cell(c2, r3, 'SHEET', '1 / 1');
    const title = String(spec.title);
    const tfs = fitFontSize(m, title, 444, 54, 28, true);
    o.push(`<text x="${TB_X + 11}" y="${r1 + 17}" font-size="12" font-weight="700" letter-spacing="0.9" fill="#666666">TITLE</text>`);
    o.push(`<text x="${TB_X + 13}" y="${f1(r1 + 92 + tfs * 0.34)}" font-size="${tfs}" font-weight="700" letter-spacing="0.6" fill="${INK}">${esc(title)}</text>`);
    o.push('</g>', '</svg>');
    return { svg: o.join('\n'), qa: st.qa, catalog: checkCatalog(spec) };
}
