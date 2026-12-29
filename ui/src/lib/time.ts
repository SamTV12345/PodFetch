import i18n from 'i18next'

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
    ['year', 365 * 24 * 3600],
    ['month', 30 * 24 * 3600],
    ['week', 7 * 24 * 3600],
    ['day', 24 * 3600],
    ['hour', 3600],
    ['minute', 60],
    ['second', 1],
]

const formatters = new Map<string, Intl.RelativeTimeFormat>()
const formatterFor = (language: string) => {
    let formatter = formatters.get(language)
    if (!formatter) {
        formatter = new Intl.RelativeTimeFormat(language, { numeric: 'auto' })
        formatters.set(language, formatter)
    }
    return formatter
}

/** "3 days ago", "yesterday", "in 2 hours" in the UI language; empty for a missing or invalid date. */
export const formatTime = (isoDate: string | null | undefined, now = Date.now()): string => {
    const time = isoDate ? Date.parse(isoDate) : Number.NaN
    if (Number.isNaN(time)) {
        return ''
    }
    const seconds = (time - now) / 1000
    const [unit, size] = UNITS.find(([, unitSeconds]) => Math.abs(seconds) >= unitSeconds) ?? ['second', 1]
    return formatterFor(i18n.language || 'en').format(Math.round(seconds / size), unit)
}

/** A position in an episode, e.g. "75:03". */
export const formatTimestamp = (ms: number) => {
    const totalSeconds = Math.floor(ms / 1000)
    const minutes = Math.floor(totalSeconds / 60)
    const seconds = totalSeconds % 60
    return `${minutes}:${seconds.toString().padStart(2, '0')}`
}
