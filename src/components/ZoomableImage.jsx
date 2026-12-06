import React, { useCallback, useRef, useState } from "react";

// The page itself is locked against browser zoom (viewport maximum-scale=1,
// so taps on the work screens never zoom by accident). Pictures in the viewer
// therefore zoom on their own: two fingers to zoom, one finger to move a
// zoomed picture, double tap to zoom in at that spot or back out.

export const MIN_SCALE = 1;
export const MAX_SCALE = 6;
const TAP_SCALE = 2.5;

const clamp = (v, lo, hi) => Math.min(hi, Math.max(lo, v));

// One pinch step. `start` is the view when the second finger touched,
// `mid0`/`d0` the finger midpoint (relative to the picture centre) and
// distance then, `mid`/`d` now. The point under the fingers stays put.
export function pinchStep(start, mid0, d0, mid, d) {
    const scale = clamp(start.scale * (d / d0), MIN_SCALE, MAX_SCALE);
    const k = scale / start.scale;
    return {
        scale,
        tx: mid.x - (mid0.x - start.tx) * k,
        ty: mid.y - (mid0.y - start.ty) * k,
    };
}

// Keep the zoomed picture covering its box: no dragging it off screen.
export function clampPan(tx, ty, scale, w, h) {
    const mx = ((scale - 1) * w) / 2;
    const my = ((scale - 1) * h) / 2;
    return { tx: clamp(tx, -mx, mx) || 0, ty: clamp(ty, -my, my) || 0 };
}

export function ZoomableImage({ src, alt, style }) {
    const [view, setViewState] = useState({ scale: 1, tx: 0, ty: 0 });
    const [touching, setTouching] = useState(false); // no animation while a finger drives it
    const viewRef = useRef(view);
    const setView = useCallback((v) => { viewRef.current = v; setViewState(v); }, []);
    const imgRef = useRef(null);
    const pointers = useRef(new Map());
    const gesture = useRef(null);
    const lastTap = useRef(null);      // {t, x, y} of the last one-finger tap
    const touchToggleAt = useRef(0);   // when a touch double tap last toggled

    const box = () => {
        const el = imgRef.current;
        // offsetWidth/Height: layout size without the CSS transform
        return { w: el?.offsetWidth || 0, h: el?.offsetHeight || 0, rect: el?.parentElement?.getBoundingClientRect() };
    };
    const rel = (p) => {
        const { rect } = box();
        if (!rect) return { x: 0, y: 0 };
        return { x: p.x - (rect.left + rect.width / 2), y: p.y - (rect.top + rect.height / 2) };
    };
    const apply = useCallback((next) => {
        const { w, h } = box();
        const s = clamp(next.scale, MIN_SCALE, MAX_SCALE);
        const p = clampPan(next.tx, next.ty, s, w, h);
        setView({ scale: s, ...p });
    }, [setView]);

    const twoFinger = () => {
        const [a, b] = [...pointers.current.values()];
        return {
            mid: rel({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }),
            d: Math.hypot(a.x - b.x, a.y - b.y) || 1,
        };
    };

    const onPointerDown = (e) => {
        // capture keeps the gesture when a finger leaves the picture; it can
        // throw for a pointer the browser no longer tracks, which must not stop us
        try { e.currentTarget.setPointerCapture?.(e.pointerId); } catch { /* ignore */ }
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        setTouching(true);
        if (pointers.current.size === 2) {
            const { mid, d } = twoFinger();
            gesture.current = { kind: "pinch", start: viewRef.current, mid0: mid, d0: d };
        } else if (pointers.current.size === 1) {
            gesture.current = { kind: "pan", start: viewRef.current, x0: e.clientX, y0: e.clientY, t0: Date.now(), moved: false };
        }
    };

    const onPointerMove = (e) => {
        if (!pointers.current.has(e.pointerId)) return;
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const g = gesture.current;
        if (!g) return;
        if (g.kind === "pinch" && pointers.current.size >= 2) {
            const { mid, d } = twoFinger();
            apply(pinchStep(g.start, g.mid0, g.d0, mid, d));
        } else if (g.kind === "pan") {
            if (Math.hypot(e.clientX - g.x0, e.clientY - g.y0) > 10) g.moved = true;
            if (g.start.scale <= 1) return;
            apply({ ...g.start, tx: g.start.tx + e.clientX - g.x0, ty: g.start.ty + e.clientY - g.y0 });
        }
    };

    const toggleAt = (x, y) => {
        if (viewRef.current.scale > 1) {
            setView({ scale: 1, tx: 0, ty: 0 });
            return;
        }
        const p = rel({ x, y });
        apply({ scale: TAP_SCALE, tx: -p.x * (TAP_SCALE - 1), ty: -p.y * (TAP_SCALE - 1) });
    };

    const onPointerUp = (e) => {
        const g = gesture.current;
        const wasTap = pointers.current.size === 1 && g?.kind === "pan" && !g.moved && Date.now() - g.t0 < 300;
        pointers.current.delete(e.pointerId);
        if (wasTap && e.pointerType !== "mouse") {
            const now = Date.now(); const prev = lastTap.current;
            if (prev && now - prev.t < 350 && Math.hypot(e.clientX - prev.x, e.clientY - prev.y) < 40) {
                lastTap.current = null;
                touchToggleAt.current = now;
                toggleAt(e.clientX, e.clientY);
            } else {
                lastTap.current = { t: now, x: e.clientX, y: e.clientY };
            }
        }
        if (pointers.current.size === 1) {
            // one finger left after a pinch: continue as a pan from here
            const [p] = [...pointers.current.values()];
            gesture.current = { kind: "pan", start: viewRef.current, x0: p.x, y0: p.y };
        } else if (pointers.current.size === 0) {
            gesture.current = null;
            setTouching(false);
        }
    };

    const onDoubleClick = (e) => {
        // a touch double tap was already handled in onPointerUp
        if (Date.now() - touchToggleAt.current < 600) return;
        toggleAt(e.clientX, e.clientY);
    };

    const onWheel = (e) => {
        // desktop: wheel / trackpad pinch zooms around the cursor
        const p = rel({ x: e.clientX, y: e.clientY });
        const f = Math.exp(-e.deltaY * 0.002);
        apply(pinchStep(viewRef.current, p, 1, p, f));
    };

    const { scale, tx, ty } = view;
    return (
        <div
            style={{ touchAction: "none", width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", overflow: "visible" }}
            // the backdrop closes the viewer, but not while zoomed in
            onClick={(e) => { if (viewRef.current.scale > 1) e.stopPropagation(); }}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerCancel={onPointerUp}
            onWheel={onWheel}
        >
            <img
                ref={imgRef}
                src={src}
                alt={alt}
                draggable={false}
                onDoubleClick={onDoubleClick}
                onClick={(e) => e.stopPropagation()}
                style={{
                    ...style,
                    transform: `translate(${tx}px, ${ty}px) scale(${scale})`,
                    transformOrigin: "center center",
                    transition: touching ? "none" : "transform 0.15s ease-out",
                    cursor: scale > 1 ? "grab" : "zoom-in",
                    userSelect: "none",
                    WebkitUserSelect: "none",
                }}
            />
        </div>
    );
}
