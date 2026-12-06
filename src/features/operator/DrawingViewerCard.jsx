import React, { useEffect, useMemo, useState } from 'react';
import { Card } from '../../components/Card.jsx';
import { PrinterIcon, ZoomIcon } from '../../components/icons.jsx';
import { InteractiveEdgeBlueprint } from './InteractiveEdgeBlueprint.jsx';
import { edgePicture } from './edgePicture.js';
import { svgToPng } from './rasterize.js';

// Presentational drawing-viewer card: renders either the interactive CAD edge
// blueprint (with Focus/Full zoom, direct edge picking, prev/next stepping, and
// optional Sheet toggle) or a static cover/drawing image, plus print/zoom tools.
export function DrawingViewerCard({
    src,
    interactive = null,
    onPrint,
    onZoom,
    onPrintSourceChange,
    styles,
    theme,
    emptyText = "no drawing uploaded",
}) {
    const [focusMode, setFocusMode] = useState(false);
    const [showCover, setShowCover] = useState(false);
    // Picking an angle (table row, edge, ‹ ›) always brings the edge map back:
    // the operator taps an angle to see which edges to cut, not the paper sheet.
    const activeRowId = interactive?.activeRow?.id ?? null;
    useEffect(() => { setShowCover(false); }, [activeRowId]);

    const hasInteractive = Boolean(interactive?.sheet);
    const hasCover = Boolean(interactive?.coverImage);
    const showingBlueprint = hasInteractive;
    const showingCover = hasInteractive && hasCover && showCover;

    // Passive SVG data URL used when zooming fullscreen or printing the active cut.
    const exportPic = useMemo(() => {
        if (!showingBlueprint || showingCover) return null;
        return edgePicture(interactive.sheet, interactive.holdName, interactive.activeRow, { focus: focusMode });
    }, [showingBlueprint, showingCover, interactive, focusMode]);

    const actionSrc = showingCover ? interactive.coverImage : showingBlueprint ? (exportPic?.src || src) : src;

    // What the print button prints = what is on screen: the drawing sheet in
    // Sheet mode, otherwise the whole hold with this cut highlighted. The map is
    // converted to PNG in advance so the print view is a ready bitmap.
    const printMap = useMemo(() => {
        if (!showingBlueprint) return null;
        return edgePicture(interactive.sheet, interactive.holdName, interactive.activeRow)?.src ?? null;
    }, [showingBlueprint, interactive]);
    const [printPng, setPrintPng] = useState(null);
    useEffect(() => {
        if (!printMap) return undefined;
        let alive = true;
        svgToPng(printMap)
            .then(png => { if (alive) setPrintPng({ from: printMap, png }); })
            .catch(() => {});
        return () => { alive = false; };
    }, [printMap]);
    const printSrc = showingCover
        ? interactive.coverImage
        : printMap
            ? (printPng?.from === printMap ? printPng.png : printMap)
            : src;
    useEffect(() => {
        onPrintSourceChange?.(printSrc ?? null);
    }, [onPrintSourceChange, printSrc]);
    useEffect(() => () => onPrintSourceChange?.(null), [onPrintSourceChange]);

    return (
        <Card data-print-hide style={styles.card}>
            <div style={styles.viewerWrap}>
                {showingBlueprint ? (
                    <div style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden" }}>
                        <InteractiveEdgeBlueprint
                            sheet={interactive.sheet}
                            holdName={interactive.holdName}
                            activeRow={interactive.activeRow}
                            holdRows={interactive.holdRows}
                            onSelectRow={interactive.onSelectRow}
                            onStepRow={interactive.onStepRow}
                            hasCover={hasCover}
                            showCover={showingCover}
                            coverImage={interactive.coverImage}
                            onToggleCover={hasCover ? () => setShowCover(v => !v) : undefined}
                            focusMode={focusMode}
                            onToggleFocus={() => setFocusMode(v => !v)}
                            onPrint={printSrc ? () => onPrint(printSrc) : undefined}
                            onZoom={actionSrc ? () => onZoom(actionSrc) : undefined}
                        />
                    </div>
                ) : actionSrc ? (
                    <div style={{ position: "relative", width: "100%", height: "100%", overflow: "hidden" }}>
                        <img src={actionSrc} alt="drawing" style={styles.viewerImg} draggable={false} />
                        <div style={styles.viewerTools}>
                            <button
                                type="button"
                                onClick={() => onPrint(actionSrc)}
                                style={styles.viewerToolBtn}
                                className="viewerToolBtn"
                                title="Print drawing"
                            >
                                <PrinterIcon size={20} />
                            </button>
                            <button
                                type="button"
                                onClick={() => onZoom(actionSrc)}
                                style={styles.viewerToolBtn}
                                className="viewerToolBtn"
                                title="Zoom image"
                            >
                                <ZoomIcon />
                            </button>
                        </div>
                    </div>
                ) : (
                    <div style={styles.viewerEmpty}>
                        <div style={{ fontSize: 12, color: theme.colors.textMuted, textAlign: "center", lineHeight: 1.4, padding: "0 16px", maxWidth: 260 }}>{emptyText}</div>
                    </div>
                )}
            </div>
        </Card>
    );
}
