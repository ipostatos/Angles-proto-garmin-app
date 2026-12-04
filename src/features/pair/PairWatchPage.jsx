import React, { useEffect, useState } from "react";
import { claimInfo, claimWatch, listStations } from "../../storage/watch.js";
import { clearPendingClaim } from "./pendingClaim.js";
import { theme } from "../../styles/theme.js";

const NO_CLAIM = "This QR code is no longer valid. Press START on the watch and scan again.";

const inputStyle = {
    height: 44, padding: "0 12px", borderRadius: 6, fontSize: 16, boxSizing: "border-box", width: "100%",
    border: `1px solid ${theme.colors.borderMedium}`, background: theme.colors.inputBg, color: theme.colors.textPrimary,
};
const labelStyle = { display: "flex", flexDirection: "column", gap: 6, fontSize: 13, fontWeight: 600 };

/**
 * Opened from the phone camera after scanning the QR on a new watch
 * (admin only). One tap pairs the watch to a station, new or existing.
 */
export function PairWatchPage({ claim, styles, onDone }) {
    const [stations, setStations] = useState(null);
    const [label, setLabel] = useState("");
    const [choice, setChoice] = useState("");
    const [newName, setNewName] = useState("");
    const [newTouched, setNewTouched] = useState(false);
    const [busy, setBusy] = useState(false);
    const [error, setError] = useState("");
    const [added, setAdded] = useState(null);
    const [watchCode, setWatchCode] = useState(null);
    // the QR is used or expired: nothing to add, only a way back
    const [dead, setDead] = useState(false);

    const markDead = () => {
        clearPendingClaim();
        setDead(true);
    };

    useEffect(() => {
        if (!claim) return;
        listStations()
            .then((list) => {
                setStations(list);
                setChoice(list.length === 1 ? String(list[0].id) : list.length === 0 ? "new" : "");
            })
            .catch(() => { setStations([]); setChoice("new"); });
        claimInfo(claim)
            .then((r) => setWatchCode(r?.code ?? null))
            .catch((err) => {
                if (err?.status === 404) {
                    clearPendingClaim();
                    setDead(true);
                }
            });
    }, [claim]);

    const shell = (children) => (
        // own font and a fixed full-screen box: this page renders outside the app shell
        <div style={{ position: "fixed", inset: 0, overflowY: "auto", display: "flex", justifyContent: "center", padding: 20, boxSizing: "border-box", background: theme.colors.background, fontFamily: theme.fonts.sans }}>
            <div style={{ width: "100%", maxWidth: 420, display: "flex", flexDirection: "column", gap: 16, color: theme.colors.textPrimary }}>
                <div style={{ fontSize: 15, fontWeight: 700, letterSpacing: "0.04em" }}>ADD A WATCH</div>
                {children}
            </div>
        </div>
    );

    if (!claim) {
        return shell(
            <>
                <div style={{ fontSize: 14 }}>Scan the QR code on the watch again.</div>
                <button type="button" style={styles.btnGhost} onClick={onDone}>Back</button>
            </>,
        );
    }

    if (dead) {
        return shell(
            <>
                <div role="alert" style={{ fontSize: 14, color: "#b91c1c", lineHeight: 1.5 }}>{NO_CLAIM}</div>
                <button type="button" style={styles.btnGhost} onClick={onDone}>Back</button>
            </>,
        );
    }

    if (added) {
        return shell(
            <>
                <div style={{ fontSize: 16, fontWeight: 600, color: "#0a7a2f" }}>Watch added to {added}</div>
                <div style={{ fontSize: 13, color: theme.colors.textMuted, lineHeight: 1.5 }}>The watch shows PAIRED in a few seconds.</div>
                <button type="button" style={styles.btnPrimary} onClick={onDone}>Done</button>
            </>,
        );
    }

    const isNew = choice === "new";
    const shownNewName = newTouched ? newName : label;

    const add = async () => {
        if (busy) return;
        const target = isNew ? { newStation: shownNewName.trim() } : { station: Number(choice) };
        if ((isNew && !target.newStation) || (!isNew && !target.station)) {
            setError(isNew ? "Name the new station." : "Pick a station.");
            return;
        }
        setBusy(true);
        setError("");
        try {
            const r = await claimWatch(claim, target, label.trim());
            setAdded(r?.station?.name ?? "the station");
        } catch (err) {
            if (err?.status === 404 && err?.code !== "no_station") {
                markDead();
                return;
            }
            setError(err?.status === 404 ? "This station no longer exists. Pick another one."
                : err?.status === 429 ? "Too many tries. Wait a few minutes."
                    : err?.message || "Something went wrong. Try again.");
            setBusy(false);
        }
    };

    return shell(
        <>
            {watchCode && (
                <div style={{ fontSize: 13, lineHeight: 1.5 }}>
                    Check that the watch shows{" "}
                    <b style={{ fontSize: 18, letterSpacing: "0.08em" }}>{`${watchCode.slice(0, 3)} ${watchCode.slice(3)}`}</b>
                    {" "}under the QR. If not, do not add it.
                </div>
            )}
            <label style={labelStyle}>
                Name of the watch
                <input style={inputStyle} aria-label="Name of the watch" placeholder="e.g. Instinct Tomek (optional)" maxLength={40}
                    value={label} onChange={(e) => setLabel(e.target.value)} />
            </label>
            <label style={labelStyle}>
                Station
                <select style={inputStyle} aria-label="Station" value={choice} disabled={stations === null}
                    onChange={(e) => setChoice(e.target.value)}>
                    {stations === null && <option value="">Loading…</option>}
                    {stations !== null && choice === "" && <option value="">Pick a station</option>}
                    {(stations ?? []).map((s) => <option key={s.id} value={String(s.id)}>{s.name}</option>)}
                    {stations !== null && <option value="new">New station…</option>}
                </select>
            </label>
            {isNew && (
                <label style={labelStyle}>
                    New station
                    <input style={inputStyle} aria-label="New station name" placeholder="e.g. Saw 2 or Tomek" maxLength={40}
                        value={shownNewName} onChange={(e) => { setNewTouched(true); setNewName(e.target.value); }} />
                </label>
            )}
            {error && <div role="alert" style={{ fontSize: 13, color: "#b91c1c", lineHeight: 1.5 }}>{error}</div>}
            <button type="button" style={{ ...styles.btnPrimary, height: 48, opacity: busy ? 0.6 : 1 }} disabled={busy} onClick={add}>
                ADD
            </button>
        </>,
    );
}
