// Turn an SVG data URL into a PNG data URL. Printing a plain bitmap is the most
// reliable path on iOS Safari; the conversion runs ahead of time (never inside
// the print tap) so window.print() can still be called synchronously.
export function svgToPng(src, maxWidth = 2400) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => {
            try {
                const w = img.naturalWidth || 1600;
                const h = img.naturalHeight || 1000;
                const k = Math.min(2, maxWidth / w);
                const canvas = document.createElement('canvas');
                canvas.width = Math.round(w * k);
                canvas.height = Math.round(h * k);
                const ctx = canvas.getContext('2d');
                if (!ctx) throw new Error('no 2d context');
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, canvas.width, canvas.height);
                ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
                resolve(canvas.toDataURL('image/png'));
            } catch (err) {
                reject(err);
            }
        };
        img.onerror = () => reject(new Error('svg did not load'));
        img.src = src;
    });
}
