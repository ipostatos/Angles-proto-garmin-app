import { formatAngle, formatSetting } from '../../core/index.ts';
import { computeSheetBoxes, findLabelModeForRow, matchesCut, ownerPartsForEdges } from '../../domain/edgeDrawing.js';
import { cutHighlight } from '../../styles/cutHighlight.js';

const BASE_INK = { main: '#1e293b', stefan: '#c02820', reverse: '#157a3d' };
const escapeText = text => String(text).replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;');
const line = ([x1, y1, x2, y2]) => `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}"/>`;
const polyPoints = pts => {
    const pairs = [];
    for (let i = 0; i < pts.length; i += 2) pairs.push(`${pts[i]},${pts[i + 1]}`);
    return pairs.join(' ');
};

export function formatCutCaption(row, mode, edgeCount) {
    if (!row) return 'Select an angle or tap an edge';
    const sawTag = mode === 'reverse'
        ? `${row.saw.toUpperCase()} · REVERSE (OD)`
        : row.saw.toUpperCase();
    const setting = formatSetting(row);
    const drawing = formatAngle(row.value);
    const edgeWord = edgeCount === 1 ? 'edge' : 'edges';
    return setting === drawing
        ? `${sawTag} ${setting} · ${edgeCount} ${edgeWord}`
        : `${sawTag} ${setting} · Drawing ${drawing} · ${edgeCount} ${edgeWord}`;
}

// Generate a self-contained passive SVG data URL from validated numeric
// geometry. Used for fullscreen pinch-zoom (ZoomableImage) and print layout.
export function edgePicture(sheet, name, row, { focus = false } = {}) {
    const labels = row ? sheet.labels.filter(l => matchesCut(l, row)) : sheet.labels;
    if (!labels.length) return null;

    const activeMode = row ? findLabelModeForRow(sheet, row) : null;
    const accent = cutHighlight(row?.saw, activeMode);
    const selected = new Set(labels.flatMap(l => l.targets.map(t => t[0])));
    const ownerParts = row ? ownerPartsForEdges(sheet, selected) : new Set();

    const { fullBox, focusBox } = computeSheetBoxes(sheet, row ? selected : null, row ? labels : null);
    const box = focus && row ? focusBox : fullBox;
    const headerH = Math.max(82, Math.round(box.w * 0.075));
    const left = box.x;
    const top = box.y - headerH;
    const width = box.w;
    const height = box.h + headerH;

    const caption = formatCutCaption(row, activeMode, selected.size);
    const titleFs = Math.max(24, Math.min(40, Math.round(width * 0.028)));
    const subFs = Math.max(20, Math.min(34, Math.round(width * 0.024)));
    const labelFs = Math.max(24, Math.min(40, Math.round(width * 0.028)));
    const paths = [...selected].map(i => line(sheet.edges[i])).join('');

    const mk = (id, color) =>
        `<marker id="${id}" viewBox="0 0 14 5" refX="13.5" refY="2.5" markerWidth="14" markerHeight="5" markerUnits="userSpaceOnUse" orient="auto"><path d="M0,0 L14,2.5 L0,5 Z" fill="${color}"/></marker>`;

    const markup = [
        `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${left} ${top} ${width} ${height}" width="${Math.round(width)}" height="${Math.round(height)}" font-family="'Arial Narrow',Arial,sans-serif">`,
        '<defs>',
        mk('mk-a', accent.ink),
        mk('mk-m', BASE_INK.main),
        mk('mk-s', BASE_INK.stefan),
        mk('mk-r', BASE_INK.reverse),
        '</defs>',
        `<rect x="${left}" y="${top}" width="${width}" height="${height}" fill="#ffffff"/>`,
        `<text x="${left + 20}" y="${top + titleFs + 6}" font-size="${titleFs}" font-weight="700" fill="#111111">${escapeText(name)}</text>`,
        `<text x="${left + 20}" y="${top + titleFs + subFs + 14}" font-size="${subFs}" font-weight="600" fill="${row ? accent.ink : '#475569'}">${escapeText(caption)}</text>`,
    ];

    if (sheet.parts?.length) {
        markup.push('<g stroke="none">');
        sheet.parts.forEach((poly, pi) => {
            const fill = ownerParts.has(pi) ? accent.panelFill : '#f8fafc';
            markup.push(`<polygon points="${polyPoints(poly)}" fill="${fill}"/>`);
        });
        markup.push('</g>');
    }

    markup.push(`<g stroke="${row ? '#94a3b8' : BASE_INK.main}" stroke-width="${row ? 2.4 : 2.8}" stroke-linecap="round">${sheet.edges.map(line).join('')}</g>`);

    if (row) {
        markup.push(
            `<g stroke="${accent.halo}" stroke-width="18" stroke-linecap="round">${paths}</g>`,
            `<g stroke="${accent.ink}" stroke-width="7.5" stroke-linecap="round">${paths}</g>`,
        );
    }

    for (const l of labels) {
        const color = row ? accent.ink : BASE_INK[l.mode];
        const markerId = row ? 'mk-a' : (l.mode === 'stefan' ? 'mk-s' : l.mode === 'reverse' ? 'mk-r' : 'mk-m');
        const [x, y] = l.at;
        const suffix = l.mode === 'reverse' ? ' (OD)' : l.mode === 'stefan' ? ' (S)' : '';
        for (const [id, ax, ay, bx, by] of l.targets) {
            if (!row && l.mode !== 'main') {
                markup.push(`<g stroke="${color}" stroke-width="4.2" stroke-linecap="round">${line(sheet.edges[id])}</g>`);
            }
            markup.push(`<polyline points="${x},${y + 8} ${ax},${ay} ${bx},${by}" fill="none" stroke="${color}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" marker-end="url(#${markerId})"/>`);
        }
        markup.push(`<text x="${x}" y="${y}" font-size="${labelFs}" font-weight="700" stroke="#ffffff" stroke-width="6" paint-order="stroke" fill="${color}">${formatAngle(l.value)}${suffix}</text>`);
    }

    markup.push('</svg>');
    return {
        src: 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(markup.join('')),
        caption,
        captionColor: accent.ink,
        mode: activeMode,
        edgeCount: selected.size,
        panelCount: ownerParts.size,
    };
}
