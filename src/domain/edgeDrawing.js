// Only strictly validated numeric geometry from the private CAD sheet enters
// the catalog. Imported SVG XML is never mounted or served directly.
const coordinate = n => Number.isFinite(n) && n >= 0 && n <= 8192;
const tuple = (a, size) => Array.isArray(a) && a.length === size && a.every(coordinate);
const validPolygon = p => Array.isArray(p) && p.length >= 6 && p.length <= 128 && p.length % 2 === 0 && p.every(coordinate);

export function validEdgeDrawing(d) {
    if (!d || d.version !== 1 || !Array.isArray(d.edges) || !d.edges.length || d.edges.length > 1024 ||
        !d.edges.every(e => tuple(e, 4)) || !Array.isArray(d.labels) || !d.labels.length || d.labels.length > 512) return false;
    if (d.parts !== undefined && (!Array.isArray(d.parts) || d.parts.length > 256 || !d.parts.every(validPolygon))) return false;
    return d.labels.every(l => l && ['main', 'stefan', 'reverse'].includes(l.mode) &&
        (l.saw === undefined || l.saw === 'main' || l.saw === 'stefan') &&
        Number.isFinite(l.value) && l.value >= 0 && l.value <= 90 && tuple(l.at, 2) &&
        Array.isArray(l.targets) && l.targets.length > 0 && l.targets.length <= 32 &&
        l.targets.every(t => Array.isArray(t) && t.length === 5 && Number.isInteger(t[0]) &&
            t[0] >= 0 && t[0] < d.edges.length && t.slice(1).every(coordinate)));
}

export function labelSaw(label) {
    if (label?.saw === 'stefan' || label?.saw === 'main') return label.saw;
    return label?.mode === 'stefan' ? 'stefan' : 'main';
}

export function matchesCut(label, row) {
    if (!label || !row) return false;
    return Math.abs(Number(label.value) - Number(row.value)) < 1e-4 && labelSaw(label) === row.saw;
}

export function findLabelModeForRow(sheet, row) {
    if (!sheet?.labels || !row) return null;
    const matched = sheet.labels.filter(l => matchesCut(l, row));
    if (!matched.length) return null;
    if (matched.some(l => l.mode === 'reverse')) return 'reverse';
    return row.saw === 'stefan' ? 'stefan' : 'main';
}

export function countEdgesForRow(sheet, row) {
    if (!sheet?.labels || !row) return 0;
    const ids = new Set();
    for (const l of sheet.labels) {
        if (!matchesCut(l, row)) continue;
        for (const t of l.targets) ids.add(t[0]);
    }
    return ids.size;
}

function distanceToSegment([x, y], [ax, ay, bx, by]) {
    const dx = bx - ax, dy = by - ay;
    const lenSq = dx * dx + dy * dy;
    if (lenSq < 1e-9) return Math.hypot(x - ax, y - ay);
    const u = Math.max(0, Math.min(1, ((x - ax) * dx + (y - ay) * dy) / lenSq));
    return Math.hypot(x - ax - u * dx, y - ay - u * dy);
}

function pointOnPolygonBoundary(pt, poly, tol = 1.5) {
    const n = poly.length / 2;
    for (let i = 0; i < n; i++) {
        const j = (i + 1) % n;
        const seg = [poly[i * 2], poly[i * 2 + 1], poly[j * 2], poly[j * 2 + 1]];
        if (distanceToSegment(pt, seg) <= tol) return true;
    }
    return false;
}

// Identify which part polygons own any of the given edge indices so the viewer
// can subtly illuminate the physical plywood panels belonging to the active cut.
export function ownerPartsForEdges(sheet, edgeIds) {
    const owners = new Set();
    if (!sheet?.parts?.length || !edgeIds?.size) return owners;
    for (const id of edgeIds) {
        const e = sheet.edges[id];
        if (!e) continue;
        const p1 = [e[0], e[1]];
        const p2 = [e[2], e[3]];
        const mid = [(e[0] + e[2]) / 2, (e[1] + e[3]) / 2];
        sheet.parts.forEach((poly, pi) => {
            if (pointOnPolygonBoundary(p1, poly) && pointOnPolygonBoundary(p2, poly) && pointOnPolygonBoundary(mid, poly)) {
                owners.add(pi);
            }
        });
    }
    return owners;
}

export function computeSheetBoxes(sheet, activeEdgeIds, activeLabels) {
    const fxs = [], fys = [];
    for (const [ax, ay, bx, by] of sheet.edges) { fxs.push(ax, bx); fys.push(ay, by); }
    for (const poly of sheet.parts ?? []) {
        for (let i = 0; i < poly.length; i += 2) { fxs.push(poly[i]); fys.push(poly[i + 1]); }
    }
    for (const l of sheet.labels) {
        fxs.push(l.at[0] - 24, l.at[0] + 155);
        fys.push(l.at[1] - 38, l.at[1] + 22);
    }
    const fLeft = Math.min(...fxs) - 28;
    const fTop = Math.min(...fys) - 28;
    const fWidth = Math.max(240, Math.max(...fxs) - fLeft + 28);
    const fHeight = Math.max(180, Math.max(...fys) - fTop + 28);
    const fullBox = { x: fLeft, y: fTop, w: fWidth, h: fHeight };

    if (!activeEdgeIds?.size || !activeLabels?.length) {
        return { fullBox, focusBox: fullBox };
    }

    const axs = [], ays = [];
    for (const id of activeEdgeIds) {
        const e = sheet.edges[id];
        if (e) { axs.push(e[0], e[2]); ays.push(e[1], e[3]); }
    }
    const owners = ownerPartsForEdges(sheet, activeEdgeIds);
    for (const pi of owners) {
        const poly = sheet.parts[pi];
        for (let i = 0; i < poly.length; i += 2) { axs.push(poly[i]); ays.push(poly[i + 1]); }
    }
    for (const l of activeLabels) {
        axs.push(l.at[0] - 20, l.at[0] + 150);
        ays.push(l.at[1] - 36, l.at[1] + 20);
        for (const [, ax, ay, bx, by] of l.targets) { axs.push(ax, bx); ays.push(ay, by); }
    }

    const padX = Math.max(55, (Math.max(...axs) - Math.min(...axs)) * 0.14);
    const padY = Math.max(55, (Math.max(...ays) - Math.min(...ays)) * 0.14);
    const x0 = Math.max(fullBox.x, Math.min(...axs) - padX);
    const y0 = Math.max(fullBox.y, Math.min(...ays) - padY);
    const x1 = Math.min(fullBox.x + fullBox.w, Math.max(...axs) + padX);
    const y1 = Math.min(fullBox.y + fullBox.h, Math.max(...ays) + padY);
    const focusBox = {
        x: x0,
        y: y0,
        w: Math.max(220, x1 - x0),
        h: Math.max(160, y1 - y0),
    };
    return { fullBox, focusBox };
}

export function describeCatalogDiff(sheet, rows) {
    if (!rows?.length) return 'This hold has no angles in the catalog yet.';
    const missingInCatalog = [];
    const seenDrawing = new Set();
    for (const l of sheet.labels) {
        const key = `${labelSaw(l)}:${l.value}`;
        if (seenDrawing.has(key)) continue;
        seenDrawing.add(key);
        if (!rows.some(r => matchesCut(l, r))) {
            missingInCatalog.push(`${labelSaw(l).toUpperCase()} ${l.value}°`);
        }
    }
    const missingOnDrawing = [];
    const seenCatalog = new Set();
    for (const r of rows) {
        const key = `${r.saw}:${r.value}`;
        if (seenCatalog.has(key)) continue;
        seenCatalog.add(key);
        if (!sheet.labels.some(l => matchesCut(l, r))) {
            missingOnDrawing.push(`${r.saw.toUpperCase()} ${r.value}°`);
        }
    }
    if (!missingInCatalog.length && !missingOnDrawing.length) return null;
    const parts = [];
    if (missingInCatalog.length) parts.push(`On drawing only: ${missingInCatalog.join(', ')}`);
    if (missingOnDrawing.length) parts.push(`In catalog only: ${missingOnDrawing.join(', ')}`);
    return `Drawing angles differ from the catalog. ${parts.join(' · ')}.`;
}

const invalid = () => { throw new Error('Expected an AVA CAD sheet with unambiguous edge callouts.'); };
const numbers = s => String(s ?? '').trim().split(/[\s,]+/).filter(Boolean).map(Number);
function coords(node, attrs) {
    return attrs.map(key => node.hasAttribute(key) ? Number(node.getAttribute(key)) : NaN);
}

function matchSingleEdge(point, edges) {
    // CAD writes leader endpoints to 0.1 px and edges to 0.01 px.
    // Accept a hit within 0.35 px only when one edge clearly owns the point.
    const hits = [];
    edges.forEach((e, i) => {
        const d = distanceToSegment(point, e);
        if (d <= 0.35) hits.push({ i, d });
    });
    if (!hits.length) invalid();
    if (hits.length === 1) return hits[0].i;
    hits.sort((a, b) => a.d - b.d);
    if (hits[0].d <= 0.12 && hits[1].d - hits[0].d >= 0.15) return hits[0].i;
    invalid();
}

export function readEdgeDrawing(xml, holdName) {
    const doc = new DOMParser().parseFromString(xml, 'image/svg+xml');
    const title = doc.querySelector('#title-block text:last-child')?.textContent?.trim();
    if (!title || doc.querySelector('parsererror')) invalid();
    const norm = s => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
    if (norm(title) !== norm(holdName)) throw new Error('The drawing title must match the selected hold.');

    const lines = [...doc.querySelectorAll('#edges-main > line, #edges-special > line')];
    const edges = lines.map(n => coords(n, ['x1', 'y1', 'x2', 'y2']));
    if (!edges.length || edges.length > 1024 || !edges.every(e => tuple(e, 4))) invalid();

    const polygons = [...doc.querySelectorAll('#part-fills > polygon')];
    const parts = polygons
        .map(p => numbers(p.getAttribute('points')))
        .filter(validPolygon);

    const labels = [];
    let leaders = [];
    for (const n of doc.querySelector('#callouts')?.children ?? []) {
        if (n.hasAttribute('marker-end')) {
            const p = n.localName === 'line' ? coords(n, ['x1', 'y1', 'x2', 'y2']) : numbers(n.getAttribute('points')).slice(-4);
            if (!tuple(p, 4)) invalid();
            leaders.push(p);
        }
        if (n.localName !== 'text') continue;
        const match = /^(\d+(?:[.,]\d+)?)°\s*(?:\((S|OD)\)\s*)?(?:\((S|OD)\))?$/.exec(n.textContent.trim());
        if (!match || !leaders.length) invalid();
        const flags = new Set([match[2], match[3]].filter(Boolean));
        const saw = flags.has('S') ? 'stefan' : 'main';
        const mode = flags.has('OD') ? 'reverse' : saw;
        const targets = leaders.map(p => [matchSingleEdge(p.slice(2), edges), ...p]);
        const entry = {
            mode,
            value: Number(match[1].replace(',', '.')),
            at: coords(n, ['x', 'y']),
            targets,
        };
        if (mode === 'reverse' && saw === 'stefan') entry.saw = 'stefan';
        labels.push(entry);
        leaders = [];
    }
    const sheet = { version: 1, edges, ...(parts.length ? { parts } : {}), labels };
    if (leaders.length || !validEdgeDrawing(sheet)) invalid();
    return sheet;
}

// Also allow importing directly from an AVA spec JSON file (parts + labels).
export function readSpecDrawing(jsonText, holdName) {
    let spec;
    try { spec = JSON.parse(jsonText); } catch { invalid(); }
    if (!spec || typeof spec !== 'object' || !spec.title) invalid();
    const norm = s => String(s || '').trim().replace(/\s+/g, ' ').toLowerCase();
    if (norm(spec.title) !== norm(holdName)) throw new Error('The drawing title must match the selected hold.');
    if (!Array.isArray(spec.parts) || !spec.parts.length || !Array.isArray(spec.labels) || !spec.labels.length) invalid();

    const parts = [];
    const edges = [];
    const sameSeg = (a, b) =>
        (Math.hypot(a[0] - b[0], a[1] - b[1]) <= 2 && Math.hypot(a[2] - b[2], a[3] - b[3]) <= 2) ||
        (Math.hypot(a[0] - b[2], a[1] - b[3]) <= 2 && Math.hypot(a[2] - b[0], a[3] - b[1]) <= 2);

    for (const poly of spec.parts) {
        if (!Array.isArray(poly) || poly.length < 3) invalid();
        const flat = [];
        for (const pt of poly) {
            if (!tuple(pt, 2)) invalid();
            flat.push(pt[0], pt[1]);
        }
        parts.push(flat);
        for (let i = 0; i < poly.length; i++) {
            const a = poly[i], b = poly[(i + 1) % poly.length];
            const seg = [a[0], a[1], b[0], b[1]];
            if (!edges.some(e => sameSeg(e, seg))) edges.push(seg);
        }
    }

    const labels = spec.labels.map(l => {
        if (!l || !tuple(l.at, 2) || !Array.isArray(l.to) || !l.to.length) invalid();
        const val = Number(String(l.v).replace(',', '.'));
        const saw = l.s ? 'stefan' : 'main';
        const mode = l.od ? 'reverse' : saw;
        const targets = l.to.map(pt => {
            if (!tuple(pt, 2)) invalid();
            let bestIdx = -1, bestDist = Infinity, bestProj = pt;
            edges.forEach((e, i) => {
                const dx = e[2] - e[0], dy = e[3] - e[1];
                const l2 = dx * dx + dy * dy;
                const u = l2 > 1e-9 ? Math.max(0, Math.min(1, ((pt[0] - e[0]) * dx + (pt[1] - e[1]) * dy) / l2)) : 0;
                const qx = e[0] + u * dx, qy = e[1] + u * dy;
                const d = Math.hypot(pt[0] - qx, pt[1] - qy);
                if (d < bestDist) { bestDist = d; bestIdx = i; bestProj = [Math.round(qx * 10) / 10, Math.round(qy * 10) / 10]; }
            });
            if (bestIdx < 0 || bestDist > 40) invalid();
            return [bestIdx, l.at[0], l.at[1] + 8, bestProj[0], bestProj[1]];
        });
        const entry = { mode, value: val, at: l.at, targets };
        if (mode === 'reverse' && saw === 'stefan') entry.saw = 'stefan';
        return entry;
    });

    const sheet = { version: 1, edges, parts, labels };
    if (!validEdgeDrawing(sheet)) invalid();
    return sheet;
}
