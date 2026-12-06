// iPhone / iPad: window.print() does nothing in a home-screen web app and is
// unreliable in Safari, so there we hand the drawing to the share sheet, which
// has "Print" (and "Save to Files"). The file is prepared ahead of the tap,
// because navigator.share() must be called synchronously inside the gesture.

export function isAppleTouch(nav = globalThis.navigator) {
    if (!nav) return false;
    const ua = nav.userAgent || '';
    return /iPhone|iPad|iPod/.test(ua) || (nav.platform === 'MacIntel' && nav.maxTouchPoints > 1);
}

export async function drawingFile(src, name = 'drawing', fetchFn = globalThis.fetch) {
    const blob = await (await fetchFn(src)).blob();
    const type = blob.type || 'image/png';
    const ext = type.includes('svg') ? 'svg' : type.includes('jpeg') ? 'jpg' : 'png';
    return new File([blob], `${name.replace(/[^\w.-]+/g, '_') || 'drawing'}.${ext}`, { type });
}

// Returns true when the share sheet was opened (the caller must not print then).
export function shareForPrint(file, nav = globalThis.navigator) {
    if (!file || !isAppleTouch(nav) || typeof nav.share !== 'function') return false;
    const data = { files: [file] };
    if (typeof nav.canShare === 'function' && !nav.canShare(data)) return false;
    nav.share(data).catch(() => {});
    return true;
}
