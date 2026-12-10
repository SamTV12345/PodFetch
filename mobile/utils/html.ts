/** The height an HTML summary page reports through postMessage, capped at 300; null for anything else. */
export const reportedHeight = (message: string): number | null => {
    try {
        const { height } = JSON.parse(message)
        return typeof height === 'number' && height > 0 ? Math.min(height, 300) : null
    } catch {
        return null
    }
}
