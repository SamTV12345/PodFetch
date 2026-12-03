import type { TFunction } from 'i18next'
import { listenedFraction } from '@/features/episodes/progress'
import type { components } from '../../../schema'

type PlaylistEpisode = components['schemas']['PodcastEpisodeWithHistory']

/** Length of all episodes together, in seconds. */
export const totalSeconds = (items: PlaylistEpisode[]) =>
    items.reduce((sum, item) => sum + (item.podcastEpisode.total_time ?? 0), 0)

/** What is left to hear, in seconds: started episodes count with their rest. */
export const remainingSeconds = (items: PlaylistEpisode[]) =>
    items.reduce(
        (sum, item) => sum + (item.podcastEpisode.total_time ?? 0) * (1 - listenedFraction(item.podcastHistoryItem)),
        0,
    )

/** "2 h 05 min", or "12 min" below an hour. */
export const formatDuration = (t: TFunction, seconds: number) => {
    const minutes = Math.round(seconds / 60)
    if (minutes < 60) return t('minutes-short', { count: minutes })
    return t('duration-hours-minutes', {
        hours: Math.floor(minutes / 60),
        minutes: String(minutes % 60).padStart(2, '0'),
    })
}

/** A shuffled copy (Fisher–Yates); `random` is replaceable for tests. */
export const shuffled = <T>(items: readonly T[], random: () => number = Math.random): T[] => {
    const copy = [...items]
    for (let i = copy.length - 1; i > 0; i--) {
        const j = Math.floor(random() * (i + 1))
        ;[copy[i], copy[j]] = [copy[j] as T, copy[i] as T]
    }
    return copy
}

/** "3 episodes · 1 h 20 min"; the length only when the episodes have one. */
export const playlistSummary = (t: TFunction, items: PlaylistEpisode[]) => {
    const total = totalSeconds(items)
    const count = t('episode-count', { count: items.length })
    return total >= 60 ? `${count} · ${formatDuration(t, total)}` : count
}
