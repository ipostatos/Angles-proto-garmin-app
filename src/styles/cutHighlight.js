// Semantic shop-floor highlight palettes for operator cut edges & active rows.
// Reverse cuts ("Odwrotnie" / OD) keep a distinct emerald palette so operators
// never overlook flipping the panel on the beam.
const PALETTES = {
    main: {
        ink: '#005bb8',
        halo: '#bfdbfe',
        tint: '#eff6ff',
        panelFill: 'rgba(0, 91, 184, 0.08)',
        panelStroke: '#93c5fd',
        badgeBg: '#dbeafe',
        badgeText: '#004999',
        label: 'MAIN',
    },
    stefan: {
        ink: '#c02820',
        halo: '#fecaca',
        tint: '#fef2f2',
        panelFill: 'rgba(192, 40, 32, 0.08)',
        panelStroke: '#fca5a5',
        badgeBg: '#fee2e2',
        badgeText: '#991b1b',
        label: 'STEFAN',
    },
    reverse: {
        ink: '#157a3d',
        halo: '#bbf7d0',
        tint: '#f0fdf4',
        panelFill: 'rgba(21, 122, 61, 0.10)',
        panelStroke: '#86efac',
        badgeBg: '#dcfce7',
        badgeText: '#166534',
        label: 'REVERSE (OD)',
    },
};

export function cutHighlight(saw, mode) {
    if (mode === 'reverse') return PALETTES.reverse;
    if (saw === 'stefan' || mode === 'stefan') return PALETTES.stefan;
    return PALETTES.main;
}
