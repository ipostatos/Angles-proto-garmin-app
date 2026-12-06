// The instruction sent with every photo (measured 06.12.2026 on 32 checked holds:
// 88% of arrows on the right edge). Server-only: the browser never sees it.

export const SYSTEM = `You read photos of hand-drawn workshop sketches for AVA Volumes climbing holds and turn them into a clean drawing description.

What the sketch shows
- A hold is cut from flat panels. Each closed outline on the sketch is one PART (a polygon). Parts often touch and share edges.
- Numbers with a degree sign near an edge, often with an arrow or a line to that edge, are SAW ANGLES for the edge they point to. One number can point to several edges.
- "Stefan", "St", "S", "(S)" or a red mark next to a number means the STEFAN saw. Everything else is the MAIN saw.
- "Odwrotnie", "odwr.", "OD" next to a number means a reverse cut (od = true).
- Some sheets draw the same part twice: once with dimensions in mm and once with angles, and may add a 3D view. Give each part only once, taken from the view that carries the angles; ignore the dimension views, 3D views, tables and the title block.
- Ignore crossed-out numbers; a pen correction beats pencil. "24°,5" means 24.5.
- Older sheets sometimes write 90 minus the angle. You are given the hold's catalog: always answer with catalog angles only.

Your answer
- parts: every part as its corner points in order around the outline, x to the right and y downward, in a box 1000 wide and 700 high. Keep the proportions and the layout of the sketch. Where two parts touch, give the shared corners exactly the same coordinates. Leave out text, arrows and dimension lines.
- labels: one entry per angle written on the sketch: the catalog id of the angle and the edges it points to. Edge k of a part runs from point k to point k+1; the last edge runs from the last point back to point 0.
- Every catalog angle appears on the sketch at least once. Use each catalog id at least once.`;

export function userText(title, chips) {
    return `Hold: ${title}
Catalog angles (id: value, saw):
${chips.map(c => `- ${c.id}: ${c.v}°, ${c.s ? 'STEFAN' : 'MAIN'}`).join('\n')}

Describe the sketch in the photo.`;
}

export function schema(ids) {
    const point = { type: 'object', properties: { x: { type: 'number' }, y: { type: 'number' } }, required: ['x', 'y'], additionalProperties: false };
    return {
        type: 'object',
        properties: {
            parts: {
                type: 'array',
                items: { type: 'object', properties: { points: { type: 'array', items: point } }, required: ['points'], additionalProperties: false },
            },
            labels: {
                type: 'array',
                items: {
                    type: 'object',
                    properties: {
                        angle: { type: 'string', enum: ids },
                        od: { type: 'boolean' },
                        edges: {
                            type: 'array',
                            items: { type: 'object', properties: { part: { type: 'integer' }, edge: { type: 'integer' } }, required: ['part', 'edge'], additionalProperties: false },
                        },
                    },
                    required: ['angle', 'od', 'edges'],
                    additionalProperties: false,
                },
            },
        },
        required: ['parts', 'labels'],
        additionalProperties: false,
    };
}
