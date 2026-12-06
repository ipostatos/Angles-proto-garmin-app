import { describe, it, expect, vi } from 'vitest';
import { isAppleTouch, drawingFile, shareForPrint } from './sharePrint.js';

const iphone = (extra = {}) => ({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)', platform: 'iPhone', maxTouchPoints: 5, ...extra });

describe('sharePrint', () => {
    it('detects iPhone and iPad (desktop-mode UA), not desktop', () => {
        expect(isAppleTouch(iphone())).toBe(true);
        expect(isAppleTouch({ userAgent: 'Macintosh', platform: 'MacIntel', maxTouchPoints: 5 })).toBe(true);
        expect(isAppleTouch({ userAgent: 'Macintosh', platform: 'MacIntel', maxTouchPoints: 0 })).toBe(false);
        expect(isAppleTouch({ userAgent: 'Windows NT 10.0', platform: 'Win32', maxTouchPoints: 0 })).toBe(false);
    });

    it('builds a named PNG file from the drawing source', async () => {
        const fetchFn = vi.fn(async () => ({ blob: async () => new Blob(['x'], { type: 'image/png' }) }));
        const f = await drawingFile('data:image/png;base64,eA==', 'Demo Hold', fetchFn);
        expect(f.name).toBe('Demo_Hold.png');
        expect(f.type).toBe('image/png');
    });

    it('opens the share sheet on iPhone and tells the caller not to print', () => {
        const share = vi.fn(() => Promise.resolve());
        const file = new File(['x'], 'd.png', { type: 'image/png' });
        expect(shareForPrint(file, iphone({ share, canShare: () => true }))).toBe(true);
        expect(share).toHaveBeenCalledWith({ files: [file] });
    });

    it('falls back to printing when not on iPhone, no file, or files cannot be shared', () => {
        const share = vi.fn(() => Promise.resolve());
        const file = new File(['x'], 'd.png', { type: 'image/png' });
        expect(shareForPrint(file, { userAgent: 'Windows', platform: 'Win32', maxTouchPoints: 0, share })).toBe(false);
        expect(shareForPrint(null, iphone({ share }))).toBe(false);
        expect(shareForPrint(file, iphone({ share, canShare: () => false }))).toBe(false);
        expect(shareForPrint(file, iphone())).toBe(false);
        expect(share).not.toHaveBeenCalled();
    });
});
