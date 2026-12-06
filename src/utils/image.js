/** Decoded size in bytes of a base64 data URL. */
export function dataUrlBytes(dataUrl) {
    const b64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
    const pad = b64.endsWith("==") ? 2 : b64.endsWith("=") ? 1 : 0;
    return Math.floor((b64.length * 3) / 4) - pad;
}

/**
 * encode(quality, scale) -> data URL. Tries lower JPEG quality first, then a
 * smaller picture, until it fits maxBytes; returns the smallest try otherwise.
 */
export function fitToBytes(encode, quality, maxBytes) {
    const qualities = [quality, 0.75, 0.65, 0.55].filter((q, i, a) => q <= quality && a.indexOf(q) === i);
    let best = null;
    for (const scale of [1, 0.8, 0.64, 0.5]) {
        for (const q of qualities) {
            const out = encode(q, scale);
            if (dataUrlBytes(out) <= maxBytes) return out;
            if (!best || dataUrlBytes(out) < dataUrlBytes(best)) best = out;
        }
    }
    return best;
}

/**
 * Resize/compress image. Returns data URL (jpeg). With maxBytes the result is
 * kept under that size (the image store takes at most 2 MB).
 */
export function compressImageFile(file, maxSize = 800, quality = 0.82, maxBytes = Infinity) {
    return new Promise((resolve, reject) => {
        if (!file?.type?.startsWith("image/")) {
            reject(new Error("Not an image"));
            return;
        }

        const img = new Image();
        const url = URL.createObjectURL(file);

        let done = false;
        const finish = (fn) => (arg) => {
            if (done) return;
            done = true;
            try {
                URL.revokeObjectURL(url);
            } finally {
                fn(arg);
            }
        };

        img.onload = finish(() => {
            const w = img.naturalWidth;
            const h = img.naturalHeight;
            let dw = w, dh = h;

            if (w > maxSize || h > maxSize) {
                if (w >= h) {
                    dw = maxSize;
                    dh = Math.round((h * maxSize) / w);
                } else {
                    dh = maxSize;
                    dw = Math.round((w * maxSize) / h);
                }
            }

            const canvas = document.createElement("canvas");
            const ctx = canvas.getContext("2d");
            if (!ctx) {
                reject(new Error("No canvas context"));
                return;
            }
            const encode = (q, scale) => {
                canvas.width = Math.max(1, Math.round(dw * scale));
                canvas.height = Math.max(1, Math.round(dh * scale));
                ctx.fillStyle = "#fff"; // transparent PNG parts become white, not black
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                return canvas.toDataURL("image/jpeg", q);
            };
            try {
                resolve(maxBytes === Infinity ? encode(quality, 1) : fitToBytes(encode, quality, maxBytes));
            } catch (e) {
                reject(e);
            }
        });

        img.onerror = finish(() => {
            reject(new Error("Failed to load image"));
        });

        img.src = url;
    });
}
