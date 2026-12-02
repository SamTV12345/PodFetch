const MEGABYTE = { size: 1e6, unit: 'MB' }
const UNITS = [{ size: 1e12, unit: 'TB' }, { size: 1e9, unit: 'GB' }, MEGABYTE]

/** "1.50 GB": decimal units, at least MB. */
export const formatBytes = (bytes: number) => {
    const { size, unit } = UNITS.find((candidate) => bytes >= candidate.size) ?? MEGABYTE
    return `${(bytes / size).toFixed(2)} ${unit}`
}
