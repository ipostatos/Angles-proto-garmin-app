// Verbatim copies of the cut-order code on main (41b85d3) before it moved to
// src/core: App.jsx selectedAngles sort and WorkModeOverlay work front.
// Frozen on purpose; do not edit to make a test pass.

// App.jsx, selectedAngles (verbatim comparator)
export function legacySort(rows, saw, dir) {
    const list = rows.filter((a) => a.saw === saw);
    return dir === 'asc'
        ? list.slice().sort((x, y) => Number(x.value) - Number(y.value) || x.hold.localeCompare(y.hold))
        : list.slice().sort((x, y) => Number(y.value) - Number(x.value) || x.hold.localeCompare(y.hold));
}

// WorkModeOverlay.jsx (verbatim loops), returning a status per row
export function legacyWorkFront(sorted, checkedAngles) {
    let lastCheckedIdx = -1;
    for (let j = sorted.length - 1; j >= 0; j--) {
        if (checkedAngles.has(sorted[j].id)) { lastCheckedIdx = j; break; }
    }
    let nextIdx = -1;
    for (let j = lastCheckedIdx + 1; j < sorted.length; j++) {
        if (!checkedAngles.has(sorted[j].id)) { nextIdx = j; break; }
    }
    return sorted.map((r, i) => {
        const checked = checkedAngles.has(r.id);
        const isNext = i === nextIdx;
        const isSkipped = !checked && !isNext && i < lastCheckedIdx;
        return checked ? 'done' : isNext ? 'next' : isSkipped ? 'skipped' : 'open';
    });
}
