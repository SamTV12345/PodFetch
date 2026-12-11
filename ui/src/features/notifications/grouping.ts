import type { Notification } from './useNotifications'

/** The server stores notification times as UTC without a zone: "2026-12-11 09:11:47.248521035". */
export const parseNotificationTime = (createdAt: string): number => {
    const iso = createdAt
        .trim()
        .replace(' ', 'T')
        .replace(/(\.\d{3})\d+/, '$1')
    return Date.parse(/[zZ]|[+-]\d\d:?\d\d$/.test(iso) ? iso : `${iso}Z`)
}

/**
 * The episode name and why the download failed. Older failed downloads have
 * both in the message: "Name (reason)".
 */
export const failure = (notification: Notification): { name: string; reason: string | null } => {
    if (notification.typeOfMessage !== 'DownloadFailed') return { name: notification.message, reason: null }
    if (notification.detail) return { name: notification.message, reason: notification.detail }
    return splitTrailingParentheses(notification.message) ?? { name: notification.message, reason: null }
}

/** "Name (a (b))" → name "Name", reason "a (b)": the last parentheses, nested ones included. */
const splitTrailingParentheses = (message: string) => {
    if (!message.endsWith(')')) return null
    let depth = 0
    for (let i = message.length - 1; i >= 0; i--) {
        if (message[i] === ')') depth++
        if (message[i] === '(') depth--
        if (depth === 0) {
            if (i < 2 || message[i - 1] !== ' ') return null
            return { name: message.slice(0, i - 1), reason: message.slice(i + 1, -1) }
        }
    }
    return null
}

/** One row of the list: a notification, or failed downloads that failed for the same reason. */
export type Entry =
    | { kind: 'single'; notification: Notification }
    | { kind: 'failures'; reason: string; notifications: Notification[] }

export type Section = { key: 'today' | 'yesterday' | 'earlier'; entries: Entry[] }

const startOfDay = (time: number) => {
    const day = new Date(time)
    day.setHours(0, 0, 0, 0)
    return day.getTime()
}

/**
 * Today, yesterday and earlier, newest first. Within each, downloads that
 * failed for the same reason become one entry where the newest of them was.
 */
export const groupNotifications = (notifications: Notification[], now = Date.now()): Section[] => {
    const today = startOfDay(now)
    const yesterday = today - 24 * 3600 * 1000
    const sectionOf = (notification: Notification): Section['key'] => {
        const time = parseNotificationTime(notification.createdAt)
        if (time >= today) return 'today'
        if (time >= yesterday) return 'yesterday'
        return 'earlier'
    }

    const sorted = [...notifications].sort(
        (a, b) => parseNotificationTime(b.createdAt) - parseNotificationTime(a.createdAt),
    )
    const sections: Section[] = []
    for (const notification of sorted) {
        const key = sectionOf(notification)
        let section = sections.find((s) => s.key === key)
        if (!section) {
            section = { key, entries: [] }
            sections.push(section)
        }
        const { reason } = failure(notification)
        const group = reason
            ? section.entries.find((entry) => entry.kind === 'failures' && entry.reason === reason)
            : undefined
        if (group?.kind === 'failures') {
            group.notifications.push(notification)
        } else if (reason) {
            section.entries.push({ kind: 'failures', reason, notifications: [notification] })
        } else {
            section.entries.push({ kind: 'single', notification })
        }
    }
    // A reason that failed only once is an ordinary entry.
    for (const section of sections) {
        section.entries = section.entries.map((entry) =>
            entry.kind === 'failures' && entry.notifications.length === 1
                ? { kind: 'single', notification: entry.notifications[0] as Notification }
                : entry,
        )
    }
    return sections
}
