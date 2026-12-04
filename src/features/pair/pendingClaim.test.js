import { describe, it, expect, beforeEach, vi } from 'vitest';
import { captureClaimFromHash, clearPendingClaim, parsePairRoute, peekPendingClaim, savePendingClaim } from './pendingClaim.js';

const CLAIM = 'AbCdEfGhIjKlMnOpQrSt_-';

describe('pending QR claim', () => {
    beforeEach(() => { sessionStorage.clear(); window.location.hash = ''; });

    it('parsePairRoute takes /pair/<22 chars> only', () => {
        expect(parsePairRoute(`/pair/${CLAIM}`)).toBe(CLAIM);
        expect(parsePairRoute('/pair/short')).toBeNull();
        expect(parsePairRoute(`/pair/${CLAIM}x`)).toBeNull();
        expect(parsePairRoute('/admin')).toBeNull();
        expect(parsePairRoute('/pair')).toBeNull();
    });

    it('save → peek returns it until clear', () => {
        savePendingClaim(CLAIM);
        expect(peekPendingClaim()).toBe(CLAIM);
        expect(peekPendingClaim()).toBe(CLAIM);
        clearPendingClaim();
        expect(peekPendingClaim()).toBeNull();
    });

    it('captureClaimFromHash keeps the claim and removes it from the address bar', () => {
        window.location.hash = `#/pair/${CLAIM}`;
        const replace = vi.spyOn(window.history, 'replaceState');
        expect(captureClaimFromHash()).toBe(true);
        expect(peekPendingClaim()).toBe(CLAIM);
        expect(window.location.hash).toBe('#/pair');
        expect(replace).toHaveBeenCalled();
        replace.mockRestore();
    });

    it('captureClaimFromHash ignores other routes', () => {
        window.location.hash = '#/admin';
        expect(captureClaimFromHash()).toBe(false);
        expect(peekPendingClaim()).toBeNull();
    });
});
