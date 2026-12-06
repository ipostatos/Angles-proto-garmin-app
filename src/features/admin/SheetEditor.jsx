import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import toast from 'react-hot-toast';
import { buildSheet, num } from '../../domain/sheet/buildSheet.js';
import { H, W } from '../../domain/sheet/constants.js';
import {
    addPart, catalogChips, clearEdge, edgeEnds, emptyState, fromSpec, labelAt, labelOnEdge, moveLabel, moveVertex,
    nearestEdge, partAt, problems, removePart, setEdgeAngle, snapPoint, storedSpec, toSpec,
} from '../../domain/sheet/editorModel.js';
import { readEdgeDrawing } from '../../domain/edgeDrawing.js';
import { storeImage } from '../../utils/storedImages.js';
import { sheetFontDataUrl, sheetPng, svgDataUrl } from './sheetRaster.js';

const RED = '#C02820', GREEN = '#157A3D', BLUE = '#1d5fd1', INK = '#111111';
const ZOOMS = [1, 1.5, 2, 3];
const TAP_PX = 22;          // finger radius on screen

/**
 * Full-screen editor: draw the parts of a hold, put the hold's catalog angles on
 * edges, see the finished sheet and save it as the hold's picture and
 * interactive map. Angles come only from the catalog, never typed.
 */
export function SheetEditor({ hold, rows, styles, onSave, onClose, initialState = null, notice = '' }) {
    const [state, setState] = useState(() => initialState || (hold.sheetSpec ? fromSpec(hold.sheetSpec) : emptyState()));
    const [history, setHistory] = useState([]);
    const [mode, setMode] = useState(state.parts.length ? 'angles' : 'parts');
    const [draft, setDraft] = useState([]);
    const [selEdge, setSelEdge] = useState(null);
    const [selPart, setSelPart] = useState(-1);
    const [zoom, setZoom] = useState(1);
    const [drag, setDrag] = useState(null);      // {kind:'vertex'|'label', from|index, at, start, moved}
    const [preview, setPreview] = useState(null); // {svg, qa, catalog}
    const [busy, setBusy] = useState(false);
    const svgRef = useRef(null);
    // sheet units per screen pixel at the current size, for finger-sized targets and lines
    const [unitsPx, setUnitsPx] = useState(2);
    useEffect(() => {
        const svg = svgRef.current;
        if (!svg || typeof ResizeObserver === 'undefined') return undefined;
        const measure = () => { const w = svg.getBoundingClientRect().width; if (w) setUnitsPx(W / w); };
        const ro = new ResizeObserver(measure);
        ro.observe(svg);
        measure();
        return () => ro.disconnect();
    }, [mode]);

    const chips = useMemo(() => catalogChips(rows), [rows]);
    const blockers = useMemo(() => problems(state, rows), [state, rows]);

    const commit = useCallback(next => {
        setHistory(h => [...h.slice(-49), state]);
        setState(next);
    }, [state]);

    const undo = () => {
        if (draft.length) { setDraft(d => d.slice(0, -1)); return; }
        if (!history.length) return;
        setState(history[history.length - 1]);
        setHistory(history.slice(0, -1));
        setSelEdge(null);
        setSelPart(-1);
    };

    const unitsPerPx = () => unitsPx;
    const toSheet = e => {
        const svg = svgRef.current;
        const ctm = svg?.getScreenCTM?.();
        if (ctm && svg.createSVGPoint) {
            const p = svg.createSVGPoint();
            p.x = e.clientX; p.y = e.clientY;
            const q = p.matrixTransform(ctm.inverse());
            return [q.x, q.y];
        }
        const r = svg.getBoundingClientRect();
        return [(e.clientX - r.left) / (r.width || 1) * W, (e.clientY - r.top) / (r.height || 1) * H];
    };

    const vertexNear = (p, tol) => {
        let best = null;
        for (const q of state.parts.flat()) {
            const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
            if (d <= tol && (!best || d < best.d)) best = { d, q };
        }
        return best?.q || null;
    };
    const labelNear = (p, tol) => {
        let best = -1, bd = Infinity;
        state.labels.forEach((l, i) => {
            const at = labelAt(state.parts, l);
            const d = Math.hypot(at[0] - p[0], at[1] - 12 - p[1]);
            if (d <= tol && d < bd) { bd = d; best = i; }
        });
        return best;
    };

    const onPointerDown = e => {
        if (mode === 'preview') return;
        e.currentTarget.setPointerCapture?.(e.pointerId);
        const p = toSheet(e), tol = TAP_PX * unitsPerPx();
        if (mode === 'parts') {
            if (draft.length) {
                if (draft.length >= 3 && Math.hypot(draft[0][0] - p[0], draft[0][1] - p[1]) <= tol) {
                    commit(addPart(state, draft));
                    setDraft([]);
                } else {
                    setDraft(d => [...d, snapPoint(state.parts, p, d)]);
                }
                return;
            }
            const v = vertexNear(p, tol);
            if (v) { setDrag({ kind: 'vertex', from: v, at: v, start: p, moved: false }); return; }
            const pi = partAt(state.parts, p);
            if (pi >= 0) { setSelPart(pi === selPart ? -1 : pi); return; }
            setSelPart(-1);
            setDraft([snapPoint(state.parts, p)]);
            return;
        }
        const li = labelNear(p, tol * 1.6);
        if (li >= 0) { setDrag({ kind: 'label', index: li, at: labelAt(state.parts, state.labels[li]), start: p, moved: false }); return; }
        setSelEdge(nearestEdge(state.parts, p, tol));
    };

    const onPointerMove = e => {
        if (!drag) return;
        const p = toSheet(e);
        const moved = drag.moved || Math.hypot(p[0] - drag.start[0], p[1] - drag.start[1]) > 6 * unitsPerPx();
        const at = drag.kind === 'vertex' ? snapPoint(state.parts.map(poly => poly.filter(q => q !== drag.from)), p) : p;
        setDrag({ ...drag, at, moved });
    };

    const onPointerUp = () => {
        if (!drag) return;
        if (drag.kind === 'vertex') {
            if (drag.moved) commit(moveVertex(state, drag.from, drag.at));
            else setDraft([drag.from]);     // a tap on a corner starts a new part there
        } else if (drag.moved) {
            commit(moveLabel(state, drag.index, drag.at));
        } else {
            setSelEdge(state.labels[drag.index].edges[0]);
        }
        setDrag(null);
    };

    // live view of a drag
    const view = useMemo(() => {
        if (drag?.kind === 'vertex' && drag.moved) return moveVertex(state, drag.from, drag.at);
        if (drag?.kind === 'label' && drag.moved) return moveLabel(state, drag.index, drag.at);
        return state;
    }, [state, drag]);

    const spec = useMemo(() => toSpec(state, { title: hold.name, rows }), [state, hold.name, rows]);
    useEffect(() => {
        if (mode !== 'preview') return undefined;
        let alive = true;
        sheetFontDataUrl()
            .catch(() => null)
            .then(fontDataUrl => { if (alive) setPreview({ ...buildSheet(spec, { fontDataUrl }) }); });
        return () => { alive = false; };
    }, [mode, spec]);

    const save = async () => {
        if (!preview || blockers.length) return;
        setBusy(true);
        try {
            const edgeDrawing = readEdgeDrawing(preview.svg, hold.name);
            const coverImage = await storeImage(await sheetPng(preview.svg));
            onSave({ coverImage, edgeDrawing, sheetSpec: storedSpec(spec) });
        } catch (err) {
            toast.error(err.message || 'Could not save the drawing.');
        } finally {
            setBusy(false);
        }
    };

    const selLabel = selEdge ? labelOnEdge(state, selEdge) : null;
    const lw = 3 * Math.max(1, unitsPx / 2);

    const box = { position: 'fixed', inset: 0, zIndex: 1000, background: '#f4f5f7', display: 'flex', flexDirection: 'column', overflow: 'hidden' };
    const bar = { display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap', padding: '8px 12px', background: '#fff', borderBottom: '1px solid #e3e5e8' };
    const tab = on => ({ ...styles.btnSmallGhost, ...(on ? { background: INK, color: '#fff', borderColor: INK } : {}) });
    const chip = (on, s) => ({ ...styles.btnSmallGhost, color: s ? RED : INK, minHeight: 40, minWidth: 64, fontWeight: 700, ...(on ? { outline: `2px solid ${BLUE}` } : {}) });

    return (
        <div style={box} role="dialog" aria-modal="true" aria-label={`Drawing editor: ${hold.name}`}>
            <div style={bar}>
                <strong style={{ marginRight: 'auto' }}>{hold.name}</strong>
                <button type="button" style={tab(mode === 'parts')} onClick={() => { setMode('parts'); setSelEdge(null); }}>1 Parts</button>
                <button type="button" style={tab(mode === 'angles')} onClick={() => { setMode('angles'); setDraft([]); setSelPart(-1); }} disabled={!state.parts.length}>2 Angles</button>
                <button type="button" style={tab(mode === 'preview')} onClick={() => { setMode('preview'); setDraft([]); setPreview(null); }} disabled={!state.parts.length}>3 Sheet</button>
                <button type="button" style={styles.btnSmallGhost} onClick={undo} disabled={!history.length && !draft.length}>Undo</button>
                <button type="button" style={styles.btnSmallGhost} onClick={onClose} aria-label="Close editor">Close</button>
            </div>

            {notice && (
                <div role="status" style={{ padding: '6px 12px', fontSize: 13, background: '#fff7ed', color: '#9a3412', borderBottom: '1px solid #fed7aa' }}>{notice}</div>
            )}

            {mode !== 'preview' ? (
                <>
                    <div style={{ flex: 1, overflow: 'auto', padding: 8 }}>
                        <svg
                            ref={svgRef}
                            data-testid="sheet-canvas"
                            viewBox={`0 0 ${W} ${H}`}
                            style={{ width: `${zoom * 100}%`, boxSizing: 'border-box', userSelect: 'none', WebkitUserSelect: 'none', background: '#fff', display: 'block', touchAction: drag || draft.length ? 'none' : 'pan-x pan-y', border: '1px solid #d5d7da', borderRadius: 6 }}
                            onPointerDown={onPointerDown}
                            onPointerMove={onPointerMove}
                            onPointerUp={onPointerUp}
                        >
                            <defs>
                                <pattern id="sheet-grid" width="100" height="100" patternUnits="userSpaceOnUse">
                                    <path d="M100 0H0V100" fill="none" stroke="#eceef1" strokeWidth="2" />
                                </pattern>
                            </defs>
                            <rect width={W} height={H} fill="url(#sheet-grid)" />
                            {view.parts.map((poly, pi) => (
                                <polygon key={pi} points={poly.map(p => p.join(',')).join(' ')}
                                    fill={pi === selPart ? '#e8f0fe' : '#fff'} stroke={INK} strokeWidth={lw} strokeLinejoin="round" />
                            ))}
                            {view.labels.flatMap((l, li) => l.edges.map(k => {
                                const ends = edgeEnds(view.parts, k);
                                return ends && <line key={`${li}-${k}`} x1={ends[0][0]} y1={ends[0][1]} x2={ends[1][0]} y2={ends[1][1]}
                                    stroke={l.od ? GREEN : l.s ? RED : INK} strokeWidth={lw * (l.s || l.od ? 1.8 : 1.2)} strokeLinecap="round" />;
                            }))}
                            {selEdge && edgeEnds(view.parts, selEdge) && (() => {
                                const [a, b] = edgeEnds(view.parts, selEdge);
                                return <line x1={a[0]} y1={a[1]} x2={b[0]} y2={b[1]} stroke={BLUE} strokeWidth={lw * 3} strokeOpacity="0.45" strokeLinecap="round" />;
                            })()}
                            {mode === 'angles' && view.labels.map((l, li) => {
                                const at = labelAt(view.parts, l);
                                const col = l.od ? GREEN : l.s ? RED : INK;
                                return (
                                    <g key={li}>
                                        {l.edges.map(k => {
                                            const ends = edgeEnds(view.parts, k);
                                            if (!ends) return null;
                                            const m = [(ends[0][0] + ends[1][0]) / 2, (ends[0][1] + ends[1][1]) / 2];
                                            return <line key={k} x1={at[0]} y1={at[1]} x2={m[0]} y2={m[1]} stroke={col} strokeWidth={lw * 0.6} strokeDasharray="10 8" />;
                                        })}
                                        <text x={at[0]} y={at[1]} textAnchor="middle" fontSize={Math.max(34, 13 * unitsPx)} fontWeight="700" fill={col}
                                            stroke="#fff" strokeWidth={Math.max(6, 3 * unitsPx)} paintOrder="stroke">
                                            {`${num(l.v)}°${l.s ? ' (S)' : ''}${l.od ? ' (OD)' : ''}`}
                                        </text>
                                    </g>
                                );
                            })}
                            {mode === 'parts' && view.parts.flat().map((q, i) => (
                                <circle key={i} cx={q[0]} cy={q[1]} r={lw * 2.2} fill="#fff" stroke={INK} strokeWidth={lw * 0.7} />
                            ))}
                            {draft.length > 0 && (
                                <g>
                                    <polyline points={draft.map(p => p.join(',')).join(' ')} fill="none" stroke={BLUE} strokeWidth={lw} />
                                    {draft.map((q, i) => <circle key={i} cx={q[0]} cy={q[1]} r={lw * (i === 0 ? 3.4 : 2.2)} fill={i === 0 ? BLUE : '#fff'} stroke={BLUE} strokeWidth={lw * 0.7} />)}
                                </g>
                            )}
                        </svg>
                    </div>

                    <div style={{ ...bar, borderTop: '1px solid #e3e5e8', borderBottom: 0 }}>
                        <span style={{ fontSize: 12, color: '#555' }}>Zoom</span>
                        {ZOOMS.map(z => <button key={z} type="button" style={tab(z === zoom)} onClick={() => setZoom(z)}>{z}×</button>)}
                        <span style={{ flex: 1 }} />
                        {mode === 'parts' && (draft.length ? (
                            <>
                                <span style={{ fontSize: 13 }}>{draft.length} corners. Tap the first corner to close.</span>
                                <button type="button" style={styles.btnSmallGhost} disabled={draft.length < 3} onClick={() => { commit(addPart(state, draft)); setDraft([]); }}>Close part</button>
                                <button type="button" style={styles.btnSmallGhost} onClick={() => setDraft([])}>Cancel</button>
                            </>
                        ) : selPart >= 0 ? (
                            <button type="button" style={styles.btnSmallGhost} onClick={() => { commit(removePart(state, selPart)); setSelPart(-1); }}>Delete part</button>
                        ) : (
                            <span style={{ fontSize: 13, color: '#555' }}>Tap corners one by one. Drag a corner to move it.</span>
                        ))}
                    </div>

                    {mode === 'angles' && (
                        <div style={{ ...bar, borderTop: '1px solid #e3e5e8', borderBottom: 0, paddingBottom: 'max(8px, env(safe-area-inset-bottom))' }}>
                            {selEdge ? (
                                <>
                                    {chips.map(c => {
                                        const on = !!selLabel && selLabel.v === c.v && selLabel.s === c.s;
                                        return (
                                            <button key={`${c.s}${c.v}`} type="button" style={chip(on, c.s)}
                                                onClick={() => commit(setEdgeAngle(state, selEdge, { v: c.v, s: c.s, od: !!selLabel?.od }))}>
                                                {num(c.v)}{c.s ? ' S' : ''}
                                            </button>
                                        );
                                    })}
                                    {!chips.length && <span style={{ fontSize: 13 }}>Add this hold&apos;s angles in the catalog first.</span>}
                                    <label style={{ display: 'flex', gap: 6, alignItems: 'center', fontSize: 13, color: GREEN, fontWeight: 600 }}>
                                        <input type="checkbox" checked={!!selLabel?.od} disabled={!selLabel}
                                            onChange={e => commit(setEdgeAngle(state, selEdge, { v: selLabel.v, s: selLabel.s, od: e.target.checked }))} />
                                        OD
                                    </label>
                                    {selLabel && <button type="button" style={styles.btnSmallGhost} onClick={() => commit(clearEdge(state, selEdge))}>Remove</button>}
                                </>
                            ) : (
                                <span style={{ fontSize: 13, color: '#555' }}>Tap an edge, then its angle. Same angle on several edges: tap each. Drag a label to move it.</span>
                            )}
                        </div>
                    )}
                </>
            ) : (
                <div style={{ flex: 1, overflow: 'auto', padding: 12, display: 'flex', flexDirection: 'column', gap: 10 }}>
                    {preview ? <img src={svgDataUrl(preview.svg)} alt={`${hold.name} sheet`} style={{ width: '100%', background: '#fff', border: '1px solid #d5d7da' }} /> : <div>Drawing the sheet…</div>}
                    {blockers.map(b => <div key={b} style={{ color: '#9a3412', background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: 4, padding: '6px 10px', fontSize: 13 }}>{b}</div>)}
                    {preview?.qa?.warnings?.length > 0 && (
                        <details style={{ fontSize: 12, color: '#555' }}>
                            <summary>Layout notes ({preview.qa.warnings.length}): drag the labels in step 2 if something overlaps</summary>
                            {preview.qa.warnings.map(w => <div key={w}>{w}</div>)}
                        </details>
                    )}
                    <div style={{ display: 'flex', gap: 8, justifyContent: 'flex-end', paddingBottom: 'env(safe-area-inset-bottom)' }}>
                        <button type="button" style={styles.btnSmallGhost} onClick={() => setMode('angles')}>Back to angles</button>
                        <button type="button" style={styles.btnPrimary} disabled={!preview || busy || blockers.length > 0} onClick={save}>
                            {busy ? 'Saving…' : 'Use this drawing'}
                        </button>
                    </div>
                </div>
            )}
        </div>
    );
}
