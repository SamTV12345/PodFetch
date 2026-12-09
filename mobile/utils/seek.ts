/** Where a skip by `delta` seconds lands, never before the start or past the end (when known). */
export const skipTarget = (current: number, delta: number, duration: number): number => {
    const target = Math.max(0, current + delta)
    return duration > 0 ? Math.min(duration, target) : target
}
