import type { components } from '@/schema'
import { listenedFraction } from '@/utils/progress'

export type QueuedEpisode = components['schemas']['PodcastEpisodeWithHistory']

/** What is left to hear, in whole minutes: started episodes count with their rest. */
export const remainingMinutes = (items: QueuedEpisode[]) =>
    Math.round(
        items.reduce((sum, { podcastEpisode, podcastHistoryItem }) => {
            const total = podcastEpisode.total_time
            return sum + total * (1 - listenedFraction(podcastHistoryItem, total))
        }, 0) / 60,
    )

export const WAITING_LIST_ORDERS = ['newest', 'oldest', 'shortest'] as const
export type WaitingListOrder = (typeof WAITING_LIST_ORDERS)[number]

/** The episodes sorted once; the user can go on moving them by hand. */
export const sorted = (items: QueuedEpisode[], order: WaitingListOrder) => {
    const published = (item: QueuedEpisode) => Date.parse(item.podcastEpisode.date_of_recording) || 0
    const compare: Record<WaitingListOrder, (a: QueuedEpisode, b: QueuedEpisode) => number> = {
        newest: (a, b) => published(b) - published(a),
        oldest: (a, b) => published(a) - published(b),
        shortest: (a, b) => a.podcastEpisode.total_time - b.podcastEpisode.total_time,
    }
    return [...items].sort(compare[order])
}
