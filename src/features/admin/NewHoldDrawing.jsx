import React, { useState } from "react";
import { parseAngleInput } from "../../core/index.ts";
import { AiPhotoButton } from "./AiPhotoButton.jsx";

const fmt = v => String(v).replace(".", ",");

/** One saw: typed angle -> chip. "36,2" and "36.2" both work. */
function AngleAdder({ label, color, saw, rows, onAdd, onRemove, styles }) {
    const [text, setText] = useState("");
    const [error, setError] = useState("");
    const add = () => {
        const p = parseAngleInput(text);
        if (!p.ok) {
            setError(p.reason === "out_of_range" ? "0 to 90 only." : "Type a number, e.g. 36,2");
            return;
        }
        if (rows.some(r => r.saw === saw && Number(r.value) === p.value)) {
            setError("Already added.");
            return;
        }
        onAdd(p.value, saw);
        setText("");
        setError("");
    };
    const mine = rows.filter(r => r.saw === saw);
    return (
        <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <div style={{ fontSize: 12, fontWeight: 700, color }}>{label}</div>
            <div style={{ display: "flex", gap: 6 }}>
                <input
                    style={{ flex: 1, height: 40, padding: "0 10px", borderRadius: 6, border: "1px solid #d5d7da", fontSize: 16 }}
                    inputMode="decimal"
                    aria-label={`${label} angle`}
                    placeholder="e.g. 36,2"
                    value={text}
                    onChange={e => setText(e.target.value)}
                    onKeyDown={e => e.key === "Enter" && add()}
                />
                <button type="button" style={styles.btnSmallGhost} onClick={add} aria-label={`Add ${label} angle`}>Add</button>
            </div>
            {error && <div style={{ fontSize: 12, color: "#9a3412" }}>{error}</div>}
            <div style={{ display: "flex", gap: 6, flexWrap: "wrap" }}>
                {mine.map(r => (
                    <span key={r.id} style={{ display: "inline-flex", alignItems: "center", gap: 4, padding: "4px 8px", borderRadius: 14, border: `1px solid ${color}`, color, fontWeight: 700, fontSize: 13 }}>
                        {fmt(r.value)}°
                        <button type="button" onClick={() => onRemove(r.id)} aria-label={`Remove ${fmt(r.value)}`} style={{ border: 0, background: "none", color, fontSize: 15, padding: 0, cursor: "pointer" }}>×</button>
                    </span>
                ))}
            </div>
        </div>
    );
}

/**
 * Right after "+" (new hold): the hold's angles, then how to make its drawing.
 * Drawing and AI need the angles first, because they may use only those.
 */
export function NewHoldDrawing({ hold, rows, styles, aiReady, onAddAngle, onRemoveAngle, onUpload, onDraw, onAiDraft, onClose }) {
    const valid = rows.filter(r => Number(r.value) > 0);
    const hasAngles = valid.length > 0;
    return (
        <div role="dialog" aria-modal="true" aria-label={`New hold ${hold.name}`}
            style={{ position: "fixed", inset: 0, zIndex: 1000, background: "rgba(0,0,0,0.35)", display: "flex", alignItems: "flex-end", justifyContent: "center" }}
            onClick={onClose}>
            <div onClick={e => e.stopPropagation()}
                style={{ background: "#fff", width: "100%", maxWidth: 520, maxHeight: "92vh", overflowY: "auto", borderRadius: "14px 14px 0 0", padding: "18px 16px calc(18px + env(safe-area-inset-bottom))", display: "flex", flexDirection: "column", gap: 16, boxSizing: "border-box" }}>
                <div>
                    <div style={{ fontSize: 12, color: "#666", letterSpacing: "0.04em" }}>NEW HOLD</div>
                    <div style={{ fontSize: 20, fontWeight: 700 }}>{hold.name}</div>
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>1. Angles of this hold</div>
                    <AngleAdder label="MAIN" color="#111111" saw="main" rows={valid} onAdd={onAddAngle} onRemove={onRemoveAngle} styles={styles} />
                    <AngleAdder label="STEFAN" color="#C02820" saw="stefan" rows={valid} onAdd={onAddAngle} onRemove={onRemoveAngle} styles={styles} />
                </div>

                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                    <div style={{ fontSize: 13, fontWeight: 600 }}>2. Drawing</div>
                    {!hasAngles && <div style={{ fontSize: 12, color: "#666" }}>Add at least one angle: the drawing uses only this hold&apos;s angles.</div>}
                    <button type="button" style={styles.btnSmallGhost} onClick={onUpload}>Upload a picture (manual)</button>
                    <button type="button" style={styles.btnSmallGhost} disabled={!hasAngles} onClick={onDraw}>Draw it in the editor</button>
                    <AiPhotoButton hold={hold} rows={valid} styles={styles} ready={aiReady} disabled={!hasAngles} onDraft={onAiDraft} />
                </div>

                <button type="button" style={{ ...styles.btnSmallGhost, alignSelf: "flex-end" }} onClick={onClose}>Later</button>
            </div>
        </div>
    );
}
