import React, { useEffect, useMemo, useRef, useState } from 'react';
import { formatAngle, formatSetting } from '../../core/index.ts';
import {
    computeSheetBoxes,
    findLabelModeForRow,
    labelSaw,
    matchesCut,
    ownerPartsForEdges,
} from '../../domain/edgeDrawing.js';
import { cutHighlight } from '../../styles/cutHighlight.js';
import { PrinterIcon, ZoomIcon } from '../../components/icons.jsx';
import isoFontUrl from '../../assets/fonts/osifont-lgpl3fe.woff';

// ISO 3098 lettering (osifont), narrow sans as fallback while it loads.
const CAD_FONT = "'AVA ISO 3098', 'Arial Narrow', Arial, sans-serif";

const BASE_INK = { main: '#1e293b', stefan: '#c02820', reverse: '#157a3d' };

function polyPoints(pts) {
    const out = [];
    for (let i = 0; i < pts.length; i += 2) out.push(`${pts[i]},${pts[i + 1]}`);
    return out.join(' ');
}

function suffixFor(mode) {
    if (mode === 'reverse') return ' (OD)';
    if (mode === 'stefan') return ' (S)';
    return '';
}

export function InteractiveEdgeBlueprint({
    sheet,
    holdName,
    activeRow,
    holdRows = [],
    onSelectRow,
    onStepRow,
    hasCover = false,
    showCover = false,
    coverImage = null,
    onToggleCover,
    focusMode = false,
    onToggleFocus,
    onPrint,
    onZoom,
}) {
    const [hoveredKey, setHoveredKey] = useState(null);
    // On-screen size of the drawing area: text, lines and balloons are sized in
    // screen pixels (like a CAD viewer), not in sheet units that shrink with the card.
    const canvasRef = useRef(null);
    const [canvasPx, setCanvasPx] = useState(null);
    useEffect(() => {
        const el = canvasRef.current;
        if (!el || typeof ResizeObserver === 'undefined') return undefined;
        const ro = new ResizeObserver(([entry]) => {
            const { width, height } = entry.contentRect;
            if (width > 0 && height > 0) setCanvasPx({ w: width, h: height });
        });
        ro.observe(el);
        return () => ro.disconnect();
    }, []);

    const activeLabels = useMemo(
        () => (activeRow ? sheet.labels.filter(l => matchesCut(l, activeRow)) : []),
        [sheet.labels, activeRow],
    );
    const activeMode = useMemo(
        () => (activeRow ? findLabelModeForRow(sheet, activeRow) : null),
        [sheet, activeRow],
    );
    const missingEdge = Boolean(activeRow && activeLabels.length === 0);
    const accent = cutHighlight(activeRow?.saw, activeMode);

    const activeEdges = useMemo(() => {
        const s = new Set();
        for (const l of activeLabels) {
            for (const t of l.targets) s.add(t[0]);
        }
        return s;
    }, [activeLabels]);

    // Several edges share one cut: number them in reading order (top to bottom,
    // then left to right) so the operator can count them off one by one.
    const edgeNumbers = useMemo(() => {
        const nums = new Map();
        if (activeEdges.size < 2) return nums;
        const mid = ei => {
            const [x1, y1, x2, y2] = sheet.edges[ei];
            return [(x1 + x2) / 2, (y1 + y2) / 2];
        };
        const rowTol = 40;
        [...activeEdges]
            .sort((a, b) => {
                const [ax, ay] = mid(a), [bx, by] = mid(b);
                return Math.abs(ay - by) > rowTol ? ay - by : ax - bx;
            })
            .forEach((ei, i) => nums.set(ei, i + 1));
        return nums;
    }, [sheet.edges, activeEdges]);

    const ownerParts = useMemo(
        () => ownerPartsForEdges(sheet, activeEdges),
        [sheet, activeEdges],
    );

    const { fullBox, focusBox } = useMemo(
        () => computeSheetBoxes(sheet, activeEdges, activeLabels),
        [sheet, activeEdges, activeLabels],
    );

    // Focus groups: edges of one cut that sit close together. When a cut spans
    // both ends of the sheet, Focus steps through the groups (1/2, 2/2) instead
    // of "zooming" to a box that is the whole sheet anyway.
    const focusGroups = useMemo(() => {
        if (!activeRow || activeEdges.size === 0) return [];
        const boxOf = ei => {
            const xs = [], ys = [];
            const e = sheet.edges[ei];
            xs.push(e[0], e[2]); ys.push(e[1], e[3]);
            for (const pi of ownerPartsForEdges(sheet, new Set([ei]))) {
                const poly = sheet.parts[pi];
                for (let i = 0; i < poly.length; i += 2) { xs.push(poly[i]); ys.push(poly[i + 1]); }
            }
            return [Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)];
        };
        const gap = fullBox.w * 0.08;
        const near = (a, b) => a[0] - gap <= b[2] && b[0] - gap <= a[2] && a[1] - gap <= b[3] && b[1] - gap <= a[3];
        let groups = [...activeEdges].map(ei => ({ edges: [ei], box: boxOf(ei) }));
        for (let merged = true; merged;) {
            merged = false;
            outer: for (let i = 0; i < groups.length; i++) {
                for (let j = i + 1; j < groups.length; j++) {
                    if (!near(groups[i].box, groups[j].box)) continue;
                    const [a, b] = [groups[i].box, groups[j].box];
                    groups[i] = { edges: [...groups[i].edges, ...groups[j].edges], box: [Math.min(a[0], b[0]), Math.min(a[1], b[1]), Math.max(a[2], b[2]), Math.max(a[3], b[3])] };
                    groups.splice(j, 1);
                    merged = true;
                    break outer;
                }
            }
        }
        groups.sort((g, h) => (g.box[0] - h.box[0]) || (g.box[1] - h.box[1]));
        const boxes = groups.length > 1
            ? groups.map(g => {
                const set = new Set(g.edges);
                const labels = activeLabels
                    .map(l => ({ ...l, targets: l.targets.filter(t => set.has(t[0])) }))
                    .filter(l => l.targets.length);
                return computeSheetBoxes(sheet, set, labels).focusBox;
            })
            : [focusBox];
        return boxes.filter(b => b.w < fullBox.w * 0.8 || b.h < fullBox.h * 0.8);
    }, [sheet, activeRow, activeEdges, activeLabels, focusBox, fullBox]);

    const [focusIdx, setFocusIdx] = useState(0);
    useEffect(() => { setFocusIdx(0); }, [activeRow?.id]);
    const canFocus = !showCover && focusGroups.length > 0;
    const focusAt = Math.min(focusIdx, Math.max(0, focusGroups.length - 1));
    const viewBox = focusMode && canFocus ? focusGroups[focusAt] : fullBox;
    const handleFocusClick = () => {
        if (!focusMode) { setFocusIdx(0); onToggleFocus(); return; }
        if (focusAt < focusGroups.length - 1) { setFocusIdx(focusAt + 1); return; }
        setFocusIdx(0);
        onToggleFocus();
    };
    const focusLabel = !focusMode
        ? 'Focus'
        : focusGroups.length > 1 ? `Focus ${focusAt + 1}/${focusGroups.length}` : 'Full';

    // Map each edge index to its label(s) so clicking any edge picks the matching cut row.
    const edgeToLabel = useMemo(() => {
        const map = new Map();
        for (const l of sheet.labels) {
            for (const t of l.targets) {
                if (!map.has(t[0])) map.set(t[0], l);
            }
        }
        return map;
    }, [sheet.labels]);

    // Resolve the catalog row corresponding to a blueprint label.
    const findRowForLabel = (label) => holdRows.find(r => matchesCut(label, r)) || null;

    const hoveredLabel = useMemo(() => {
        if (!hoveredKey) return null;
        return sheet.labels.find(l => `${labelSaw(l)}:${l.value}:${l.mode}` === hoveredKey) || null;
    }, [sheet.labels, hoveredKey]);

    const hoveredEdges = useMemo(() => {
        const s = new Set();
        if (!hoveredLabel) return s;
        for (const l of sheet.labels) {
            if (labelSaw(l) === labelSaw(hoveredLabel) && Math.abs(l.value - hoveredLabel.value) < 1e-4) {
                for (const t of l.targets) s.add(t[0]);
            }
        }
        return s;
    }, [sheet.labels, hoveredLabel]);

    const hoveredAccent = hoveredLabel ? cutHighlight(labelSaw(hoveredLabel), hoveredLabel.mode) : null;
    const hoveredRow = hoveredLabel ? findRowForLabel(hoveredLabel) : null;

    // Adaptive stroke & font scale relative to current viewBox width so text stays
    // crisp and readable even in narrow operator cards or dense 9-part sheets.
    // Sheet units per screen pixel ("meet" fit: the tighter axis wins).
    const u = canvasPx
        ? Math.max(viewBox.w / canvasPx.w, viewBox.h / canvasPx.h)
        : viewBox.w / 400;
    // Callouts keep the sheet's own proportions (34 units on the 2000-unit CAD
    // sheet) once the card is small, so neighbouring labels never collide.
    const labelFs = Math.min(12.5 * u, 36);
    const baseStroke = 1.1 * u;
    const activeStroke = 2.4 * u;
    const haloStroke = 5 * u;
    const leaderStroke = 0.75 * u;
    const hitStroke = 22 * u;
    const arrowL = 9 * u, arrowW = 3 * u;

    // Item-number balloons (ISO 6433 style): a small circle beside each edge of
    // the active cut, joined by a thin leader. Each balloon tries spots along the
    // edge, outside the panel first, and takes the one clear of callout text.
    const balloons = useMemo(() => {
        const out = new Map();
        if (!edgeNumbers.size) return out;
        const r = 6.5 * u;
        const textBoxes = sheet.labels.map(l => {
            const chars = formatAngle(l.value).length + suffixFor(l.mode).length;
            const fs = Math.max(labelFs * 1.12, 11 * u);
            return [l.at[0] - 3 * u, l.at[1] - fs * 0.9, l.at[0] + chars * fs * 0.62, l.at[1] + fs * 0.3];
        });
        const leaderSegs = [];
        for (const l of sheet.labels) {
            for (const [, ax, ay, bx, by] of l.targets) {
                leaderSegs.push([l.at[0], l.at[1] + 8, ax, ay], [ax, ay, bx, by]);
            }
        }
        const segDist = (px, py, [ax, ay, bx, by]) => {
            const dx = bx - ax, dy = by - ay, l2 = dx * dx + dy * dy;
            const t = l2 ? Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / l2)) : 0;
            return Math.hypot(px - ax - t * dx, py - ay - t * dy);
        };
        const placed = [];
        const hitsBox = (cx, cy, [x0, y0, x1, y1]) => {
            const dx = Math.max(x0 - cx, 0, cx - x1), dy = Math.max(y0 - cy, 0, cy - y1);
            return dx * dx + dy * dy < (r + 2 * u) ** 2;
        };
        const ordered = [...edgeNumbers].sort((a, b) => a[1] - b[1]);
        for (const [ei, n] of ordered) {
            const [x1, y1, x2, y2] = sheet.edges[ei];
            const len = Math.hypot(x2 - x1, y2 - y1) || 1;
            let nx = -(y2 - y1) / len, ny = (x2 - x1) / len;
            const owners = [...ownerPartsForEdges(sheet, new Set([ei]))];
            if (owners.length === 1) {
                const poly = sheet.parts[owners[0]];
                let cx = 0, cy = 0;
                for (let i = 0; i < poly.length; i += 2) { cx += poly[i]; cy += poly[i + 1]; }
                cx /= poly.length / 2; cy /= poly.length / 2;
                const mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
                if ((cx - mx) * nx + (cy - my) * ny > 0) { nx = -nx; ny = -ny; }
            }
            let best = null;
            [0.5, 0.32, 0.68, 0.18, 0.82].forEach((t, ti) => {
                [1, -1].forEach((side, si) => {
                    [9, 16].forEach((g, gi) => {
                        const ex = x1 + (x2 - x1) * t, ey = y1 + (y2 - y1) * t;
                        const gap = g * u;
                        const bx = ex + side * nx * (gap + r), by = ey + side * ny * (gap + r);
                        let cost = ti * 1 + si * 3 + gi * 2;
                        for (const b of textBoxes) if (hitsBox(bx, by, b)) cost += 100;
                        for (const sg of leaderSegs) if (segDist(bx, by, sg) < r + 1.5 * u) cost += 30;
                        for (const sg of sheet.edges) if (segDist(bx, by, sg) < r + 1 * u) cost += 30;
                        for (const p of placed) if (Math.hypot(p[0] - bx, p[1] - by) < 2 * r + 3 * u) cost += 100;
                        if (!best || cost < best.cost) best = { cost, ex, ey, bx, by, lx: ex + side * nx * gap, ly: ey + side * ny * gap };
                    });
                });
            });
            placed.push([best.bx, best.by]);
            out.set(ei, { n, ...best });
        }
        return out;
    }, [sheet, edgeNumbers, u, labelFs]);

    const hasStefan = sheet.labels.some(l => l.mode === 'stefan');
    const hasReverse = sheet.labels.some(l => l.mode === 'reverse');

    const activeIdx = activeRow ? holdRows.findIndex(r => r.id === activeRow.id) : -1;
    const canStep = Boolean(onStepRow && holdRows.length > 1);

    const handlePickLabel = (label) => {
        if (!onSelectRow) return;
        const row = findRowForLabel(label);
        if (row) onSelectRow(row.id);
    };

    const settingText = activeRow ? formatSetting(activeRow) : null;
    const drawingText = activeRow ? formatAngle(activeRow.value) : null;

    return (
        <div
            style={{
                display: 'flex',
                flexDirection: 'column',
                width: '100%',
                height: '100%',
                minHeight: 0,
                background: '#ffffff',
                borderRadius: 4,
                overflow: 'hidden',
            }}
        >
            <style>{`
                @font-face {
                    font-family: 'AVA ISO 3098';
                    src: url(${isoFontUrl}) format('woff');
                    font-display: swap;
                }
                @keyframes cadEdgeDraw { from { stroke-dashoffset: 1; } to { stroke-dashoffset: 0; } }
                @keyframes cadFadeIn { from { opacity: 0; } to { opacity: 1; } }
                .cad-edge-draw {
                    stroke-dasharray: 1;
                    stroke-dashoffset: 1;
                    animation: cadEdgeDraw 420ms cubic-bezier(0.3, 0, 0.2, 1) forwards;
                }
                .cad-halo, .cad-balloon {
                    opacity: 0;
                    animation: cadFadeIn 260ms ease-out forwards;
                }
                @media (prefers-reduced-motion: reduce) {
                    .cad-edge-draw { animation: none; stroke-dashoffset: 0; }
                    .cad-halo, .cad-balloon { animation: none; opacity: 1; }
                }
            `}</style>

            {/* Compact single-source HUD bar (eliminates duplicated SVG/HTML titles) */}
            <div
                role="status"
                style={{
                    display: 'flex',
                    flexWrap: 'wrap',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    gap: 6,
                    padding: '6px 8px',
                    borderBottom: '1px solid #eef0f3',
                    background: missingEdge ? '#fff7ed' : activeRow ? accent.tint : '#fafbfc',
                    flexShrink: 0,
                }}
            >
                <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6, minWidth: 0 }}>
                    {activeRow ? (
                        missingEdge ? (
                            <span style={{ fontSize: 12, fontWeight: 600, color: '#9a3412' }}>
                                No mapped edge for {activeRow.saw.toUpperCase()} {settingText}
                            </span>
                        ) : (
                            <>
                                <span
                                    style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        padding: '2px 7px',
                                        borderRadius: 4,
                                        background: accent.badgeBg,
                                        color: accent.badgeText,
                                        fontSize: 11,
                                        fontWeight: 700,
                                        letterSpacing: '0.04em',
                                    }}
                                >
                                    {activeMode === 'reverse' ? 'REVERSE (OD) · FLIP' : accent.label}
                                </span>
                                <span
                                    style={{
                                        fontSize: 16,
                                        fontWeight: 800,
                                        color: accent.ink,
                                        fontVariantNumeric: 'tabular-nums',
                                    }}
                                >
                                    {settingText}
                                </span>
                                {settingText !== drawingText && (
                                    <span style={{ fontSize: 11, color: '#475569', fontVariantNumeric: 'tabular-nums' }}>
                                        Dwg {drawingText}
                                    </span>
                                )}
                                {activeEdges.size > 1 && (
                                    <span
                                        title={`Cut ${activeEdges.size} edges at this angle`}
                                        style={{
                                            padding: '0 5px',
                                            borderRadius: 3,
                                            border: `1px solid ${accent.ink}`,
                                            color: accent.ink,
                                            fontSize: 11,
                                            fontWeight: 600,
                                            fontVariantNumeric: 'tabular-nums',
                                        }}
                                    >
                                        ×{activeEdges.size}
                                    </span>
                                )}
                                <span style={{ fontSize: 11, color: '#64748b' }}>
                                    · {activeEdges.size} {activeEdges.size === 1 ? 'edge' : 'edges'}
                                    {ownerParts.size > 0 ? ` · ${ownerParts.size} ${ownerParts.size === 1 ? 'part' : 'parts'}` : ''}
                                </span>
                            </>
                        )
                    ) : hoveredLabel ? (
                        <>
                            <span
                                style={{
                                    padding: '2px 6px',
                                    borderRadius: 4,
                                    background: hoveredAccent.badgeBg,
                                    color: hoveredAccent.badgeText,
                                    fontSize: 10,
                                    fontWeight: 700,
                                }}
                            >
                                {hoveredAccent.label}
                            </span>
                            <span style={{ fontSize: 13, fontWeight: 700, color: hoveredAccent.ink, fontVariantNumeric: 'tabular-nums' }}>
                                {hoveredRow ? formatSetting(hoveredRow) : formatAngle(hoveredLabel.value)}
                            </span>
                            <span style={{ fontSize: 11, color: '#64748b' }}>
                                Click to select
                            </span>
                        </>
                    ) : (
                        <>
                            <span style={{ fontSize: 13, fontWeight: 700, color: '#111111' }}>{holdName}</span>
                            <span style={{ fontSize: 11, color: '#64748b' }}>Tap an edge or angle</span>
                        </>
                    )}
                </div>

                <div style={{ display: 'flex', alignItems: 'center', gap: 4, flexShrink: 0 }}>
                    {canStep && (
                        <>
                            <button
                                type="button"
                                aria-label="Previous angle"
                                title="Previous angle"
                                onClick={() => onStepRow(-1)}
                                style={pillBtnStyle(false)}
                            >
                                ‹
                            </button>
                            <span style={{ fontSize: 10, color: '#64748b', minWidth: 26, textAlign: 'center', fontVariantNumeric: 'tabular-nums' }}>
                                {activeIdx >= 0 ? `${activeIdx + 1}/${holdRows.length}` : `—/${holdRows.length}`}
                            </span>
                            <button
                                type="button"
                                aria-label="Next angle"
                                title="Next angle"
                                onClick={() => onStepRow(1)}
                                style={pillBtnStyle(false)}
                            >
                                ›
                            </button>
                        </>
                    )}
                    {canFocus && onToggleFocus && (
                        <button
                            type="button"
                            onClick={handleFocusClick}
                            aria-pressed={focusMode}
                            title={!focusMode ? 'Zoom to the edges of this cut'
                                : focusAt < focusGroups.length - 1 ? 'Next group of edges' : 'Show the whole hold'}
                            style={pillBtnStyle(focusMode)}
                        >
                            {focusLabel}
                        </button>
                    )}
                    {hasCover && onToggleCover && (
                        <button
                            type="button"
                            onClick={onToggleCover}
                            aria-pressed={showCover}
                            title="Switch between interactive edge map and full drawing sheet"
                            style={pillBtnStyle(showCover)}
                        >
                            {showCover ? 'Map' : 'Sheet'}
                        </button>
                    )}
                    {onPrint && (
                        <button type="button" onClick={onPrint} title="Print drawing" aria-label="Print drawing" style={pillBtnStyle(false)}>
                            <PrinterIcon size={14} />
                        </button>
                    )}
                    {onZoom && (
                        <button type="button" onClick={onZoom} title="Zoom image" aria-label="Zoom image" style={pillBtnStyle(false)}>
                            <span style={{ display: 'inline-flex', transform: 'scale(0.72)' }}><ZoomIcon /></span>
                        </button>
                    )}
                </div>
            </div>

            {/* Interactive SVG Canvas */}
            <div ref={canvasRef} style={{ position: 'relative', flex: '1 1 auto', minHeight: 200, maxHeight: '70vh', aspectRatio: `${fullBox.w} / ${fullBox.h}`, width: '100%' }}>
                {showCover && coverImage ? (
                    <img
                        src={coverImage}
                        alt={`${holdName} drawing sheet`}
                        draggable={false}
                        style={{ width: '100%', height: '100%', objectFit: 'contain', display: 'block' }}
                    />
                ) : (
                <svg
                    role="img"
                    aria-label={
                        activeRow && !missingEdge
                            ? `${activeRow.saw.toUpperCase()} ${settingText} · Drawing ${drawingText} · ${activeEdges.size} ${activeEdges.size === 1 ? 'edge' : 'edges'}`
                            : `${holdName} interactive CAD blueprint`
                    }
                    viewBox={`${viewBox.x} ${viewBox.y} ${viewBox.w} ${viewBox.h}`}
                    preserveAspectRatio="xMidYMid meet"
                    style={{
                        width: '100%',
                        height: '100%',
                        display: 'block',
                        userSelect: 'none',
                        WebkitUserSelect: 'none',
                    }}
                    fontFamily={CAD_FONT}
                >
                    <defs>
                        <marker id="ib-ak" viewBox="0 0 14 5" refX="13.5" refY="2.5" markerWidth={arrowL} markerHeight={arrowW} markerUnits="userSpaceOnUse" orient="auto">
                            <path d="M0,0 L14,2.5 L0,5 Z" fill={BASE_INK.main} />
                        </marker>
                        <marker id="ib-as" viewBox="0 0 14 5" refX="13.5" refY="2.5" markerWidth={arrowL} markerHeight={arrowW} markerUnits="userSpaceOnUse" orient="auto">
                            <path d="M0,0 L14,2.5 L0,5 Z" fill={BASE_INK.stefan} />
                        </marker>
                        <marker id="ib-ar" viewBox="0 0 14 5" refX="13.5" refY="2.5" markerWidth={arrowL} markerHeight={arrowW} markerUnits="userSpaceOnUse" orient="auto">
                            <path d="M0,0 L14,2.5 L0,5 Z" fill={BASE_INK.reverse} />
                        </marker>
                        <marker id="ib-act" viewBox="0 0 14 5" refX="13.5" refY="2.5" markerWidth={arrowL} markerHeight={arrowW} markerUnits="userSpaceOnUse" orient="auto">
                            <path d="M0,0 L14,2.5 L0,5 Z" fill={accent.ink} />
                        </marker>
                        {hoveredAccent && (
                            <marker id="ib-hov" viewBox="0 0 14 5" refX="13.5" refY="2.5" markerWidth={arrowL} markerHeight={arrowW} markerUnits="userSpaceOnUse" orient="auto">
                                <path d="M0,0 L14,2.5 L0,5 Z" fill={hoveredAccent.ink} />
                            </marker>
                        )}
                    </defs>

                    {/* Layer 1: Panel fills — highlight physical plywood pieces owning the active cut */}
                    {sheet.parts?.length > 0 && (
                        <g stroke="none">
                            {sheet.parts.map((poly, pi) => (
                                <polygon
                                    key={pi}
                                    points={polyPoints(poly)}
                                    fill={ownerParts.has(pi) ? accent.panelFill : (activeRow ? '#f8fafc' : '#fafbfc')}
                                />
                            ))}
                        </g>
                    )}

                    {/* Layer 2: Base edges */}
                    <g strokeLinecap="round" strokeLinejoin="round">
                        {sheet.edges.map(([x1, y1, x2, y2], ei) => {
                            if (activeEdges.has(ei)) return null;
                            const mapped = edgeToLabel.get(ei);
                            const isSpecialOverview = !activeRow && mapped && mapped.mode !== 'main';
                            const stroke = activeRow
                                ? '#94a3b8'
                                : (isSpecialOverview ? BASE_INK[mapped.mode] : BASE_INK.main);
                            const width = isSpecialOverview ? baseStroke * 1.45 : baseStroke;
                            return <line key={ei} x1={x1} y1={y1} x2={x2} y2={y2} stroke={stroke} strokeWidth={width} />;
                        })}
                    </g>

                    {/* Layer 3: Hovered edge preview */}
                    {hoveredAccent && hoveredEdges.size > 0 && (
                        <g strokeLinecap="round" pointerEvents="none">
                            {[...hoveredEdges].map(ei => {
                                if (activeEdges.has(ei)) return null;
                                const [x1, y1, x2, y2] = sheet.edges[ei];
                                return (
                                    <React.Fragment key={ei}>
                                        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={hoveredAccent.halo} strokeWidth={haloStroke * 0.8} />
                                        <line x1={x1} y1={y1} x2={x2} y2={y2} stroke={hoveredAccent.ink} strokeWidth={activeStroke * 0.72} />
                                    </React.Fragment>
                                );
                            })}
                        </g>
                    )}

                    {/* Layer 4: Active cut edges with breathing halo */}
                    {activeEdges.size > 0 && (
                        <g key={activeRow?.id} strokeLinecap="round" pointerEvents="none">
                            {[...activeEdges].map(ei => {
                                const [x1, y1, x2, y2] = sheet.edges[ei];
                                return (
                                    <React.Fragment key={ei}>
                                        <line
                                            className="cad-halo"
                                            x1={x1} y1={y1} x2={x2} y2={y2}
                                            stroke={accent.halo}
                                            strokeOpacity={0.45}
                                            strokeWidth={haloStroke}
                                        />
                                        <line
                                            className="cad-edge-draw"
                                            pathLength={1}
                                            x1={x1} y1={y1} x2={x2} y2={y2}
                                            stroke={accent.ink}
                                            strokeWidth={activeStroke}
                                        />
                                    </React.Fragment>
                                );
                            })}
                        </g>
                    )}

                    {/* Layer 4b: Item-number balloons when one cut spans several edges */}
                    {balloons.size > 0 && (
                        <g key={`b-${activeRow?.id}`} pointerEvents="none" textAnchor="middle">
                            {[...balloons].map(([ei, b]) => (
                                <g
                                    key={`num-${ei}`}
                                    data-edge-number={b.n}
                                    className="cad-balloon"
                                    style={{ animationDelay: `${260 + (b.n - 1) * 45}ms` }}
                                >
                                    <line x1={b.ex} y1={b.ey} x2={b.lx} y2={b.ly} stroke={accent.ink} strokeWidth={0.9 * u} />
                                    <circle cx={b.bx} cy={b.by} r={6.5 * u} fill="#ffffff" stroke={accent.ink} strokeWidth={0.9 * u} />
                                    <text x={b.bx} y={b.by} dy="0.36em" fontSize={9.5 * u} fill={accent.ink}>
                                        {b.n}
                                    </text>
                                </g>
                            ))}
                        </g>
                    )}

                    {/* Layer 5: Wide transparent hit-targets on every mapped edge for effortless touch/click */}
                    {onSelectRow && (
                        <g>
                            {sheet.edges.map(([x1, y1, x2, y2], ei) => {
                                const label = edgeToLabel.get(ei);
                                if (!label) return null;
                                const key = `${labelSaw(label)}:${label.value}:${label.mode}`;
                                const row = findRowForLabel(label);
                                if (!row) return null;
                                return (
                                    <line
                                        key={`hit-${ei}`}
                                        x1={x1} y1={y1} x2={x2} y2={y2}
                                        stroke="transparent"
                                        strokeWidth={hitStroke}
                                        strokeLinecap="round"
                                        style={{ cursor: 'pointer' }}
                                        role="button"
                                        tabIndex={0}
                                        aria-label={`Select ${labelSaw(label).toUpperCase()} ${formatSetting(row)} (Drawing ${formatAngle(label.value)})`}
                                        onMouseEnter={() => setHoveredKey(key)}
                                        onMouseLeave={() => setHoveredKey(prev => (prev === key ? null : prev))}
                                        onClick={() => handlePickLabel(label)}
                                        onKeyDown={(e) => {
                                            if (e.key === 'Enter' || e.key === ' ') {
                                                e.preventDefault();
                                                handlePickLabel(label);
                                            }
                                        }}
                                    />
                                );
                            })}
                        </g>
                    )}

                    {/* Layer 6: Interactive callout leaders & labels */}
                    <g>
                        {sheet.labels.map((l, li) => {
                            const isAct = activeRow ? matchesCut(l, activeRow) : false;
                            const key = `${labelSaw(l)}:${l.value}:${l.mode}`;
                            const isHov = hoveredKey === key;
                            const dimmed = Boolean(activeRow && !isAct && !isHov);
                            const color = isAct
                                ? accent.ink
                                : isHov && hoveredAccent
                                    ? hoveredAccent.ink
                                    : BASE_INK[l.mode];
                            const mk = isAct
                                ? 'ib-act'
                                : isHov && hoveredAccent
                                    ? 'ib-hov'
                                    : (l.mode === 'stefan' ? 'ib-as' : l.mode === 'reverse' ? 'ib-ar' : 'ib-ak');
                            const [x, y] = l.at;
                            const clickable = Boolean(onSelectRow && findRowForLabel(l));
                            return (
                                <g
                                    key={li}
                                    opacity={dimmed ? 0.24 : 1}
                                    style={clickable ? { cursor: 'pointer' } : undefined}
                                    onMouseEnter={clickable ? () => setHoveredKey(key) : undefined}
                                    onMouseLeave={clickable ? () => setHoveredKey(prev => (prev === key ? null : prev)) : undefined}
                                    onClick={clickable ? () => handlePickLabel(l) : undefined}
                                >
                                    {l.targets.map(([, ax, ay, bx, by], ti) => (
                                        <polyline
                                            key={ti}
                                            points={`${x},${y + 8} ${ax},${ay} ${bx},${by}`}
                                            fill="none"
                                            stroke={color}
                                            strokeWidth={isAct ? leaderStroke * 1.4 : leaderStroke}
                                            strokeLinecap="round"
                                            strokeLinejoin="round"
                                            markerEnd={`url(#${mk})`}
                                        />
                                    ))}
                                    <text
                                        x={x}
                                        y={y}
                                        fontSize={isAct ? Math.max(labelFs * 1.12, 11 * u) : labelFs}
                                        fill={color}
                                        stroke="#ffffff"
                                        strokeWidth={3 * u}
                                        paintOrder="stroke"
                                    >
                                        {formatAngle(l.value)}{suffixFor(l.mode)}
                                    </text>
                                </g>
                            );
                        })}
                    </g>
                </svg>
                )}

                {/* Minimal bottom-left legend in overview mode */}
                {!activeRow && !showCover && (
                    <div
                        style={{
                            position: 'absolute',
                            left: 8,
                            bottom: 10,
                            display: 'flex',
                            gap: 10,
                            alignItems: 'center',
                            background: 'rgba(255,255,255,0.92)',
                            padding: '3px 8px',
                            borderRadius: 4,
                            border: '1px solid #eef0f3',
                            fontSize: 10,
                            fontWeight: 600,
                            color: '#475569',
                            pointerEvents: 'none',
                        }}
                    >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                            <span style={{ width: 10, height: 2.5, background: BASE_INK.main, borderRadius: 2 }} />
                            MAIN
                        </span>
                        {hasStefan && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: BASE_INK.stefan }}>
                                <span style={{ width: 10, height: 3, background: BASE_INK.stefan, borderRadius: 2 }} />
                                STEFAN
                            </span>
                        )}
                        {hasReverse && (
                            <span style={{ display: 'inline-flex', alignItems: 'center', gap: 4, color: BASE_INK.reverse }}>
                                <span style={{ width: 10, height: 3, background: BASE_INK.reverse, borderRadius: 2 }} />
                                (OD)
                            </span>
                        )}
                    </div>
                )}
            </div>
        </div>
    );
}

function pillBtnStyle(active) {
    return {
        height: 24,
        minWidth: 24,
        padding: '0 7px',
        borderRadius: 4,
        border: `1px solid ${active ? '#1a1a1a' : '#d8dde6'}`,
        background: active ? '#1a1a1a' : '#ffffff',
        color: active ? '#ffffff' : '#334155',
        fontSize: 11,
        fontWeight: 600,
        cursor: 'pointer',
        display: 'inline-flex',
        alignItems: 'center',
        justifyContent: 'center',
        lineHeight: 1,
    };
}
