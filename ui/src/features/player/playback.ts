import type { components } from '../../../schema'
import type { QueuedEpisode } from './queue'

type Episode = components['schemas']['PodcastEpisodeDto']
type History = components['schemas']['EpisodeDto']

/** From this share on, an episode counts as listened to. */
export const PLAYED_THRESHOLD = 0.95

/** How much of the episode was listened to, from 0 to 1. */
export const playedFraction = (episode: Episode, history?: History | null): number => {
    if (!history?.position || !episode.total_time) {
        return 0
    }
    return Math.min(1, history.position / episode.total_time)
}

export const isFinished = (item: QueuedEpisode) =>
    item.podcastEpisode.total_time > 0 &&
    playedFraction(item.podcastEpisode, item.podcastHistoryItem) >= PLAYED_THRESHOLD

export type StartAt =
    /** Where it was left; a finished episode asks before starting over. */
    | 'resume'
    /** Where it was left; a finished episode starts over without asking (next/previous). */
    | 'resume-or-restart'
    | 'start'
    | { seconds: number }

/**
 * Where playback starts, or `'ask'` when a finished episode should only play
 * again after the user confirmed it.
 */
export const startPosition = (item: QueuedEpisode, at: StartAt): number | 'ask' => {
    if (typeof at === 'object') {
        return at.seconds
    }
    if (at === 'start') {
        return 0
    }
    if (isFinished(item)) {
        return at === 'resume' ? 'ask' : 0
    }
    return item.podcastHistoryItem?.position ?? 0
}
