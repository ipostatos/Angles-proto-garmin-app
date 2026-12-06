// 2D helpers for the drawing-sheet generator (port of the AVA drawing.py helpers).

export const hypot = (x, y) => Math.hypot(x, y);

export function segProj(p, a, b) {
    const [ax, ay] = a, [bx, by] = b, [px, py] = p;
    const dx = bx - ax, dy = by - ay;
    const l2 = dx * dx + dy * dy;
    if (l2 < 1e-9) return { d: hypot(px - ax, py - ay), q: [ax, ay], u: 0 };
    const u = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2));
    const qx = ax + u * dx, qy = ay + u * dy;
    return { d: hypot(px - qx, py - qy), q: [qx, qy], u };
}

export const segLen = (a, b) => hypot(b[0] - a[0], b[1] - a[1]);

export function segIntersects(a, b, c, d, eps = 1e-6) {
    const ccw = (p1, p2, p3) => (p3[1] - p1[1]) * (p2[0] - p1[0]) - (p2[1] - p1[1]) * (p3[0] - p1[0]);
    const d1 = ccw(a, b, c), d2 = ccw(a, b, d), d3 = ccw(c, d, a), d4 = ccw(c, d, b);
    return ((d1 > eps && d2 < -eps) || (d1 < -eps && d2 > eps)) &&
        ((d3 > eps && d4 < -eps) || (d3 < -eps && d4 > eps));
}

export function segRectIntersects(a, b, rect) {
    const [rx0, ry0, rx1, ry1] = rect;
    if ((rx0 <= a[0] && a[0] <= rx1 && ry0 <= a[1] && a[1] <= ry1) ||
        (rx0 <= b[0] && b[0] <= rx1 && ry0 <= b[1] && b[1] <= ry1)) return true;
    const c = [[rx0, ry0], [rx1, ry0], [rx1, ry1], [rx0, ry1]];
    for (let i = 0; i < 4; i++) if (segIntersects(a, b, c[i], c[(i + 1) % 4])) return true;
    return false;
}

export const rectIntersects = (r1, r2, pad = 0) =>
    !(r1[2] + pad <= r2[0] || r2[2] + pad <= r1[0] || r1[3] + pad <= r2[1] || r2[3] + pad <= r1[1]);

export function ptInPoly(p, poly) {
    const [x, y] = p;
    let inside = false;
    for (let i = 0, n = poly.length; i < n; i++) {
        const [x1, y1] = poly[i], [x2, y2] = poly[(i + 1) % n];
        if ((y1 > y) !== (y2 > y) && x < (x2 - x1) * (y - y1) / (y2 - y1 + 1e-12) + x1) inside = !inside;
    }
    return inside;
}

const deg = r => r * 180 / Math.PI;
// Python's % is a floored modulo; keep it so angles stay in [0, 180).
export const pmod = (a, m) => ((a % m) + m) % m;

export function incidenceAngleDeg(pFrom, pTo, ea0, eb0) {
    const ea = Math.atan2(eb0[1] - ea0[1], eb0[0] - ea0[0]);
    const la = Math.atan2(pTo[1] - pFrom[1], pTo[0] - pFrom[0]);
    const inc = pmod(Math.abs(deg(la - ea)), 180);
    return Math.min(inc, 180 - inc);
}

export function segmentsCollinearOverlap(a, b, c, d, angTol = 1.5, distTol = 3.0) {
    const lab = segLen(a, b), lcd = segLen(c, d);
    if (lab < 1e-3 || lcd < 1e-3) return 0;
    const a1 = pmod(deg(Math.atan2(b[1] - a[1], b[0] - a[0])), 180);
    const a2 = pmod(deg(Math.atan2(d[1] - c[1], d[0] - c[0])), 180);
    let diff = Math.abs(a1 - a2);
    diff = Math.min(diff, 180 - diff);
    if (diff > angTol) return 0;
    const ux = (b[0] - a[0]) / lab, uy = (b[1] - a[1]) / lab;
    const dc = Math.abs((c[0] - a[0]) * -uy + (c[1] - a[1]) * ux);
    const dd = Math.abs((d[0] - a[0]) * -uy + (d[1] - a[1]) * ux);
    if (Math.max(dc, dd) > distTol) return 0;
    const t1 = (c[0] - a[0]) * ux + (c[1] - a[1]) * uy;
    const t2 = (d[0] - a[0]) * ux + (d[1] - a[1]) * uy;
    return Math.max(0, Math.min(lab, Math.max(t1, t2)) - Math.max(0, Math.min(t1, t2)));
}

export const sameSegment = (a, b, c, d, tol = 2.5) =>
    (hypot(a[0] - c[0], a[1] - c[1]) <= tol && hypot(b[0] - d[0], b[1] - d[1]) <= tol) ||
    (hypot(a[0] - d[0], a[1] - d[1]) <= tol && hypot(b[0] - c[0], b[1] - c[1]) <= tol);

export class UnionFind {
    constructor(n) { this.p = Array.from({ length: n }, (_, i) => i); }
    find(x) {
        while (this.p[x] !== x) { this.p[x] = this.p[this.p[x]]; x = this.p[x]; }
        return x;
    }
    union(a, b) {
        const ra = this.find(a), rb = this.find(b);
        if (ra !== rb) this.p[ra] = rb;
    }
}

// Python round(x, n) is round-half-even on the binary value; for drawing
// coordinates plain rounding is equivalent within a hundredth of a pixel.
export const round = (x, n = 0) => { const f = 10 ** n; return Math.round(x * f) / f; };
