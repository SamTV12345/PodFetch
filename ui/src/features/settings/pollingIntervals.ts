import type { TFunction } from 'i18next'

/** The units an interval is entered in, as minutes. A month counts 30 days. */
export const INTERVAL_UNITS = [
    { unit: 'minutes', minutes: 1 },
    { unit: 'hours', minutes: 60 },
    { unit: 'days', minutes: 60 * 24 },
    { unit: 'weeks', minutes: 60 * 24 * 7 },
    { unit: 'months', minutes: 60 * 24 * 30 },
] as const

export type IntervalUnit = (typeof INTERVAL_UNITS)[number]['unit']

/** The unit select's value for "no interval of its own". */
export const STANDARD = 'standard'

const minutesPer = (unit: IntervalUnit) => INTERVAL_UNITS.find((u) => u.unit === unit)?.minutes ?? 1

/** [minutes] as an amount of the largest unit it fills evenly: 10080 is 1 week, 90 is 90 minutes. */
export const splitInterval = (minutes: number): { amount: number; unit: IntervalUnit } => {
    const fitting = [...INTERVAL_UNITS].reverse().find((u) => minutes % u.minutes === 0) ?? INTERVAL_UNITS[0]
    return { amount: minutes / fitting.minutes, unit: fitting.unit }
}

export const joinInterval = (amount: number, unit: IntervalUnit) => Math.max(1, Math.round(amount)) * minutesPer(unit)

/** "15 minutes", "2 hours", "1 week", in the user's language. */
export const formatInterval = (minutes: number, t: TFunction) => {
    const { amount, unit } = splitInterval(minutes)
    return t(`interval-${unit}`, { count: amount })
}
