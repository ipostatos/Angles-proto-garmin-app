import React, { useMemo, useRef } from 'react';
import toast from 'react-hot-toast';
import { describeCatalogDiff, readEdgeDrawing, readSpecDrawing } from '../../domain/edgeDrawing.js';
import { edgePicture } from '../operator/edgePicture.js';

export function EdgeDrawingInput({ hold, rows, styles, onChange, onZoom }) {
    const input = useRef(null);

    const diffWarning = useMemo(() => {
        if (!hold?.edgeDrawing) return null;
        return describeCatalogDiff(hold.edgeDrawing, rows);
    }, [hold, rows]);

    const preview = useMemo(() => {
        if (!hold?.edgeDrawing) return null;
        return edgePicture(hold.edgeDrawing, hold.name, null);
    }, [hold]);

    async function importSheet(event) {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (!file) return;
        try {
            if (file.size > 2_000_000) throw new Error('Drawing exceeds 2 MB.');
            const text = await file.text();
            const isJson = file.name.toLowerCase().endsWith('.json') || text.trimStart().startsWith('{');
            const sheet = isJson ? readSpecDrawing(text, hold.name) : readEdgeDrawing(text, hold.name);
            const diff = describeCatalogDiff(sheet, rows);
            if (diff) throw new Error(diff);
            onChange(hold.id, sheet);
            const partSuffix = sheet.parts?.length ? `${sheet.parts.length} parts · ` : '';
            toast.success(`Interactive CAD ready (${partSuffix}${sheet.edges.length} edges). Save catalog to apply.`);
        } catch (error) {
            toast.error(error.message || 'Could not read the CAD drawing.');
        }
    }

    const partCount = hold?.edgeDrawing?.parts?.length || 0;
    const edgeCount = hold?.edgeDrawing?.edges?.length || 0;
    const cutCount = hold?.edgeDrawing?.labels?.length || 0;

    return (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 6, marginBottom: 4 }}>
            <div style={{ fontSize: 11, color: '#888888' }}>Interactive edge map (SVG / spec JSON)</div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
                <input ref={input} hidden type="file" accept=".svg,.json,image/svg+xml,application/json" onChange={importSheet} />
                <button type="button" style={styles.btnSmallGhost} onClick={() => input.current.click()}>
                    {hold.edgeDrawing ? 'Replace interactive CAD' : 'Add interactive CAD'}
                </button>
                {hold.edgeDrawing && (
                    <button type="button" style={styles.btnSmallGhost} onClick={() => onChange(hold.id, undefined)}>
                        Remove
                    </button>
                )}
            </div>
            {hold.edgeDrawing && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div
                        style={{
                            fontSize: 11,
                            fontWeight: 600,
                            padding: '4px 8px',
                            borderRadius: 4,
                            background: diffWarning ? '#fff7ed' : '#f0fdf4',
                            border: `1px solid ${diffWarning ? '#fed7aa' : '#bbf7d0'}`,
                            color: diffWarning ? '#9a3412' : '#166534',
                        }}
                    >
                        {diffWarning
                            ? diffWarning
                            : `${partCount ? `${partCount} parts · ` : ''}${edgeCount} edges · ${cutCount} callouts ✓`}
                    </div>
                    {preview?.src && (
                        <img
                            src={preview.src}
                            alt={`${hold.name} interactive preview`}
                            onClick={onZoom ? () => onZoom(preview.src) : undefined}
                            style={{
                                width: '100%',
                                maxHeight: 150,
                                objectFit: 'contain',
                                border: '1px solid #eeeeee',
                                borderRadius: 6,
                                background: '#ffffff',
                                cursor: onZoom ? 'zoom-in' : 'default',
                            }}
                        />
                    )}
                </div>
            )}
        </div>
    );
}
