/** A copy of `items` with the one at `from` moved to `to`; places outside the list change nothing. */
export const moved = <T>(items: readonly T[], from: number, to: number): T[] => {
    const next = [...items]
    if (from === to || !(from in next) || !(to in next)) return next
    next.splice(to, 0, ...next.splice(from, 1))
    return next
}

/** Where a row dragged `distance` down (or up, below 0) from `from` would be dropped. */
export const dropIndex = (from: number, distance: number, rowHeight: number, count: number) =>
    Math.max(0, Math.min(count - 1, from + Math.round(distance / rowHeight)))

/** How many rows the row at `index` makes way (-1, 0 or 1) while `from` is held over `to`. */
export const makesWay = (index: number, from: number, to: number) => {
    if (index > from && index <= to) return -1
    if (index < from && index >= to) return 1
    return 0
}
