import { describe, it, expect, afterEach } from 'vitest';
import { render, cleanup, fireEvent } from '@testing-library/react';
import { ZoomableImage, pinchStep, clampPan, MIN_SCALE, MAX_SCALE } from './ZoomableImage.jsx';

afterEach(cleanup);

describe('pinchStep', () => {
    it('scales by the ratio of finger distances', () => {
        const r = pinchStep({ scale: 1, tx: 0, ty: 0 }, { x: 0, y: 0 }, 100, { x: 0, y: 0 }, 300);
        expect(r.scale).toBe(3);
    });

    it('keeps the point between the fingers in place', () => {
        // fingers centred 50px right of the image centre, zoom x2 -> image moves left by 50
        const r = pinchStep({ scale: 1, tx: 0, ty: 0 }, { x: 50, y: 0 }, 100, { x: 50, y: 0 }, 200);
        expect(r.tx).toBe(-50);
        expect(r.ty).toBe(0);
    });

    it('never goes below 1x or above the maximum', () => {
        expect(pinchStep({ scale: 1, tx: 0, ty: 0 }, { x: 0, y: 0 }, 100, { x: 0, y: 0 }, 10).scale).toBe(MIN_SCALE);
        expect(pinchStep({ scale: 4, tx: 0, ty: 0 }, { x: 0, y: 0 }, 100, { x: 0, y: 0 }, 1000).scale).toBe(MAX_SCALE);
    });
});

describe('clampPan', () => {
    it('stops the picture from being dragged off screen', () => {
        // 200x100 picture at 2x may move at most 100 / 50 px each way
        expect(clampPan(500, -500, 2, 200, 100)).toEqual({ tx: 100, ty: -50 });
    });

    it('centres the picture at 1x', () => {
        expect(clampPan(30, 40, 1, 200, 100)).toEqual({ tx: 0, ty: 0 });
    });
});

describe('ZoomableImage', () => {
    it('lets the picture take finger gestures itself', () => {
        const { getByAltText } = render(<ZoomableImage src="x.png" alt="Zoomed" />);
        expect(getByAltText('Zoomed').parentElement.style.touchAction).toBe('none');
    });

    it('double tap zooms in and the next double tap zooms back out', () => {
        const { getByAltText } = render(<ZoomableImage src="x.png" alt="Zoomed" />);
        const img = getByAltText('Zoomed');
        fireEvent.doubleClick(img);
        expect(img.style.transform).toContain('scale(2.5)');
        fireEvent.doubleClick(img);
        expect(img.style.transform).toContain('scale(1)');
    });

    it('two quick finger taps zoom in once, even if the browser also sends a double click', () => {
        const { getByAltText } = render(<ZoomableImage src="x.png" alt="Zoomed" />);
        const img = getByAltText('Zoomed');
        const box = img.parentElement;
        const tap = () => {
            fireEvent.pointerDown(box, { pointerId: 1, pointerType: 'touch', clientX: 10, clientY: 10 });
            fireEvent.pointerUp(box, { pointerId: 1, pointerType: 'touch', clientX: 10, clientY: 10 });
        };
        tap(); tap();
        expect(img.style.transform).toContain('scale(2.5)');
        fireEvent.doubleClick(img);
        expect(img.style.transform).toContain('scale(2.5)');
    });

    it('a tap on the picture does not close the viewer', () => {
        let closed = false;
        const { getByAltText } = render(
            <div onClick={() => { closed = true; }}><ZoomableImage src="x.png" alt="Zoomed" /></div>
        );
        fireEvent.click(getByAltText('Zoomed'));
        expect(closed).toBe(false);
    });

    it('a tap on the dark backdrop still closes the viewer, but not while zoomed in', () => {
        let closed = 0;
        const { getByAltText } = render(
            <div onClick={() => { closed += 1; }}><ZoomableImage src="x.png" alt="Zoomed" /></div>
        );
        const img = getByAltText('Zoomed');
        fireEvent.click(img.parentElement);
        expect(closed).toBe(1);
        fireEvent.doubleClick(img);
        fireEvent.click(img.parentElement);
        expect(closed).toBe(1);
    });
});
