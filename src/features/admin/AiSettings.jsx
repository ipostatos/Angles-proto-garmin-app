import React, { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { forgetAiKey, getAiStatus, saveAiKey, setAiEnabled } from "../../storage/ai.js";

/** SETTINGS → AI DRAFTS: the Anthropic key and the on/off switch. Model is fixed (Haiku 5.5). */
export function AiSettings({ styles, inputStyle, Section }) {
    const [status, setStatus] = useState(null);
    const [key, setKey] = useState("");
    const [pw, setPw] = useState("");
    const [busy, setBusy] = useState("");

    const reload = () => getAiStatus().then(setStatus).catch(() => setStatus({ error: true }));
    useEffect(() => { reload(); }, []);

    const run = async (what, fn, ok) => {
        setBusy(what);
        try {
            await fn();
            setKey("");
            setPw("");
            toast.success(ok);
            await reload();
        } catch (err) {
            toast.error(err.message || "Could not save.");
        } finally {
            setBusy("");
        }
    };

    if (!status) return null;
    if (status.error) return <Section title="AI DRAFTS" text="Could not load the AI settings." />;

    return (
        <Section
            title="AI DRAFTS"
            text="Optional. With your Anthropic API key, a hold drawing can start from a photo of the paper sketch: the model (Claude Haiku 5.5, the cheapest, about $0.002 per photo) makes a draft that opens in the drawing editor for checking. The key is stored encrypted on the server and never shown again. Photos are sent to Anthropic."
        >
            <div style={{ fontSize: 13 }}>
                {status.configured
                    ? <>Key: <strong>…{status.last4}</strong> · Model: {status.model}</>
                    : status.keyUnreadable
                        ? "The saved key can no longer be read (the server secret changed). Enter it again."
                        : "No key yet."}
            </div>
            {status.configured && (
                <label style={{ display: "flex", gap: 8, alignItems: "center", fontSize: 13 }}>
                    <input
                        type="checkbox"
                        checked={status.enabled}
                        disabled={busy === "toggle"}
                        onChange={(e) => run("toggle", () => setAiEnabled(e.target.checked), e.target.checked ? "AI drafts on." : "AI drafts off.")}
                    />
                    Show “From photo (AI)” in the hold panel
                </label>
            )}
            <input style={inputStyle} type="password" name="anthropic-api-key" autoComplete="off" spellCheck={false} aria-label="Anthropic API key" placeholder={status.configured ? "New Anthropic API key (sk-ant-…)" : "Anthropic API key (sk-ant-…)"} value={key} onChange={(e) => setKey(e.target.value)} />
            <input style={inputStyle} type="password" name="admin-password-ai" autoComplete="current-password" aria-label="Your admin password" placeholder="Your admin password (to confirm)" value={pw} onChange={(e) => setPw(e.target.value)} />
            <div style={{ display: "flex", gap: 8, flexWrap: "wrap" }}>
                <button type="button" style={styles.btnPrimary} disabled={busy === "key" || !key.trim() || !pw} onClick={() => run("key", () => saveAiKey(key.trim(), pw), "Key checked and saved.")}>
                    {busy === "key" ? "CHECKING…" : "SAVE KEY"}
                </button>
                {status.configured && (
                    <button type="button" style={styles.btnSmallGhost} disabled={busy === "forget" || !pw} onClick={() => run("forget", () => forgetAiKey(pw), "Key removed.")}>
                        Remove key
                    </button>
                )}
            </div>
        </Section>
    );
}
