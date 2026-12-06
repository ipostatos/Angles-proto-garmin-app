import React, { useRef, useState } from "react";
import toast from "react-hot-toast";
import { draftFromPhoto } from "../../storage/ai.js";
import { aiChips, draftToState } from "../../domain/sheet/aiDraft.js";
import { compressImageFile } from "../../utils/image.js";

/** "From photo (AI)": photo of the paper sketch -> AI draft -> opens in the drawing editor. */
export function AiPhotoButton({ hold, rows, styles, onDraft, ready = true, disabled = false }) {
    const input = useRef(null);
    const [busy, setBusy] = useState(false);

    const pick = () => {
        if (!ready) {
            toast.error("Add your Anthropic API key first: SETTINGS → AI DRAFTS.");
            return;
        }
        if (!aiChips(rows).length) {
            toast.error("Add this hold's angles to the catalog first: the AI may use only them.");
            return;
        }
        input.current?.click();
    };

    const read = async (e) => {
        const file = e.target.files?.[0];
        e.target.value = "";
        if (!file) return;
        setBusy(true);
        try {
            // 1568 px is the most the model reads at full detail
            const image = await compressImageFile(file, 1568, 0.85, 2_400_000);
            const chips = aiChips(rows);
            const draft = await draftFromPhoto({ title: hold.name, chips, image });
            const state = draftToState(draft, chips);
            if (!state.parts.length) throw new Error("No parts found on the photo. Try a straighter, brighter photo or draw it.");
            onDraft(state);
        } catch (err) {
            toast.error(err.message || "The AI draft did not work. Draw it instead.");
        } finally {
            setBusy(false);
        }
    };

    return (
        <>
            <input ref={input} hidden type="file" accept="image/*" onChange={read} />
            <button type="button" style={{ ...styles.btnSmallGhost, ...(ready ? {} : { opacity: 0.6 }) }} disabled={busy || disabled} onClick={pick}>
                {busy ? "Reading the photo… (up to a minute)" : ready ? "From photo (AI)" : "From photo (AI): key needed"}
            </button>
        </>
    );
}
