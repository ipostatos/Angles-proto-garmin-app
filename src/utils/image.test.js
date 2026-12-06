import { describe, it, expect } from 'vitest';
import { dataUrlBytes, fitToBytes } from './image.js';

const fake = (bytes) => 'data:image/jpeg;base64,' + 'A'.repeat(Math.ceil(bytes * 4 / 3));

describe('dataUrlBytes', () => {
    it('counts the decoded bytes of a base64 data URL', () => {
        expect(dataUrlBytes('data:image/jpeg;base64,QUJD')).toBe(3);
    });
});

describe('fitToBytes', () => {
    it('keeps the first try when it already fits', () => {
        const calls = [];
        const out = fitToBytes((q, s) => { calls.push([q, s]); return fake(1000); }, 0.85, 5000);
        expect(calls).toEqual([[0.85, 1]]);
        expect(dataUrlBytes(out)).toBeLessThanOrEqual(5000);
    });

    it('lowers the quality, then the size, until the picture fits', () => {
        const calls = [];
        // size depends on quality and scale; only q 0.55 at scale 0.8 fits
        const out = fitToBytes((q, s) => { calls.push([q, s]); return fake(q * s * 10000); }, 0.85, 4500);
        expect(dataUrlBytes(out)).toBeLessThanOrEqual(4500);
        expect(calls[0]).toEqual([0.85, 1]);
        expect(calls.some(([, s]) => s < 1)).toBe(true);
    });

    it('returns the smallest try when nothing fits, so the server can still answer', () => {
        const out = fitToBytes(() => fake(10_000_000), 0.85, 100);
        expect(out.startsWith('data:image/jpeg;base64,')).toBe(true);
    });
});
