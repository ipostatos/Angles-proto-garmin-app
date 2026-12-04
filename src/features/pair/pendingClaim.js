// The one-time claim from a watch's QR (https://avacut.vercel.app/#/pair/<claim>).
// It is moved out of the address bar right away and kept in sessionStorage, so
// it survives the admin sign-in but not the browser tab.
const KEY = 'angles_pending_claim';
const CLAIM_RE = /^[A-Za-z0-9_-]{22}$/;

/** `/pair/<claim>` → claim, anything else → null. */
export function parsePairRoute(route) {
    const m = typeof route === 'string' ? route.match(/^\/pair\/([^/?#]+)$/) : null;
    return m && CLAIM_RE.test(m[1]) ? m[1] : null;
}

export function savePendingClaim(claim) {
    try { sessionStorage.setItem(KEY, claim); } catch { /* private mode: the page still has it in memory */ }
}

export function peekPendingClaim() {
    try {
        const v = sessionStorage.getItem(KEY);
        return v && CLAIM_RE.test(v) ? v : null;
    } catch { return null; }
}

export function clearPendingClaim() {
    try { sessionStorage.removeItem(KEY); } catch { /* nothing kept */ }
}

/**
 * Called once before the app renders: on `#/pair/<claim>` keep the claim and
 * replace the address with `#/pair` (no history entry with the secret).
 * @returns {boolean} true when a claim was captured
 */
export function captureClaimFromHash() {
    const claim = parsePairRoute((window.location.hash || '').replace(/^#/, ''));
    if (!claim) return false;
    savePendingClaim(claim);
    window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#/pair`);
    return true;
}
