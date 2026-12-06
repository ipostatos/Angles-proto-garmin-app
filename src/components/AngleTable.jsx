import React from 'react';
import { formatSetting } from '../core/index.ts';
import { cutHighlight } from '../styles/cutHighlight.js';

export function AngleTable({ rows, onPick, styles, activeId }) {
    return (
        <div style={styles.table} className="print-table-container">
            {rows.map((r) => {
                const isActive = r.id === activeId;
                const accent = cutHighlight(r.saw, r.edgeMode);
                const isReverse = r.edgeMode === 'reverse';
                return (
                    <button
                        key={r.id}
                        onClick={() => onPick(r.id)}
                        style={isActive ? {
                            ...styles.tableRow,
                            ...styles.tableRowActive,
                            border: `1px solid ${accent.ink}`,
                            boxShadow: `inset 4px 0 ${accent.ink}`,
                            background: accent.tint,
                        } : styles.tableRow}
                        className="print-table-row"
                        aria-current={isActive ? "true" : undefined}
                    >
                        <span style={styles.angleCell}>{formatSetting(r)}</span>
                        <span style={{ ...styles.nameCell, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6, minWidth: 0 }}>
                            <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{r.hold}</span>
                            {isReverse && (
                                <span
                                    title="Reverse cut (Odwrotnie) — flip panel"
                                    style={{
                                        flexShrink: 0,
                                        padding: '1px 5px',
                                        borderRadius: 3,
                                        background: '#dcfce7',
                                        color: '#166534',
                                        fontSize: 9,
                                        fontWeight: 700,
                                        letterSpacing: '0.03em',
                                    }}
                                >
                                    OD
                                </span>
                            )}
                        </span>
                    </button>
                );
            })}
            {rows.length === 0 ? <div style={styles.tableEmpty} /> : null}
        </div>
    );
}

export default AngleTable;
