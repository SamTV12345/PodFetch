import type { TFunction } from 'i18next'
import type { Option } from '@/components/CustomSelect'

/** The intervals offered, in minutes. */
export const POLLING_PRESETS = [15, 30, 60, 120, 360, 720, 1440]

/** The select's value for "no interval of its own". */
export const STANDARD = 'standard'

/** "15 min", "2 h", "1 day", in the user's language. */
export const formatInterval = (minutes: number, t: TFunction) => {
    if (minutes % 1440 === 0) return t('interval-days', { count: minutes / 1440 })
    if (minutes % 60 === 0) return t('interval-hours', { count: minutes / 60 })
    return t('interval-minutes', { count: minutes })
}

/**
 * The choices for an interval select: "Standard (…)" with what it currently
 * means, the presets, and the current value if it is none of them (e.g. a
 * POLLING_INTERVAL of 300).
 */
export const intervalOptions = (standardMinutes: number, current: number | null | undefined, t: TFunction) => {
    const minutes = [...POLLING_PRESETS]
    if (current != null && !minutes.includes(current)) minutes.push(current)
    minutes.sort((a, b) => a - b)
    return [
        { value: STANDARD, label: t('interval-standard', { interval: formatInterval(standardMinutes, t) }) },
        ...minutes.map((m) => ({ value: String(m), label: formatInterval(m, t) })),
    ] satisfies Option[]
}

export const toSelectValue = (minutes: number | null | undefined) => (minutes == null ? STANDARD : String(minutes))

export const fromSelectValue = (value: string) => (value === STANDARD ? null : Number(value))
