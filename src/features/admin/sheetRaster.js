// The generated sheet SVG -> the hold's PNG picture, in the browser. The SVG
// carries osifont as a data URL, because an SVG drawn as an image cannot use
// the page's fonts.
import fontUrl from '../../assets/fonts/osifont-lgpl3fe.woff';

let fontData = null;
export async function sheetFontDataUrl() {
    if (!fontData) {
        fontData = fetch(fontUrl).then(r => r.blob()).then(blob => new Promise((resolve, reject) => {
            const fr = new FileReader();
            fr.onload = () => resolve(fr.result.replace(/^data:[^;,]*/, 'data:font/woff'));
            fr.onerror = () => reject(fr.error);
            fr.readAsDataURL(blob);
        }));
        fontData.catch(() => { fontData = null; });
    }
    return fontData;
}

export const svgDataUrl = svg => `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;

/** Draw the SVG on a 2000x1414 white canvas; the short wait lets the embedded font settle. */
export function sheetPng(svg, width = 2000, height = 1414) {
    return new Promise((resolve, reject) => {
        const img = new Image();
        img.onload = () => setTimeout(() => {
            try {
                const canvas = document.createElement('canvas');
                canvas.width = width;
                canvas.height = height;
                const ctx = canvas.getContext('2d');
                if (!ctx) throw new Error('no 2d context');
                ctx.fillStyle = '#ffffff';
                ctx.fillRect(0, 0, width, height);
                ctx.drawImage(img, 0, 0, width, height);
                resolve(canvas.toDataURL('image/png'));
            } catch (err) {
                reject(err);
            }
        }, 250);
        img.onerror = () => reject(new Error('The sheet could not be drawn.'));
        img.src = svgDataUrl(svg);
    });
}
