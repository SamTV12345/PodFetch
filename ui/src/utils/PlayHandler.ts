import type { components } from '../../schema'
import type { AudioPlayerPlay } from '../store/AudioPlayerSlice'
import useCommon from '../store/CommonSlice'

type Episode = components['schemas']['PodcastEpisodeDto']
type Chapter = components['schemas']['PodcastChapterDto']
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

/** The episode as the player loads it: with its listening position and chapters. */
export const toPlayable = (episode: Episode, chapters: Chapter[], history?: History | null): AudioPlayerPlay => ({
    podcastEpisode: episode,
    podcastHistoryItem: history ? { ...history, position: history.position ?? 0 } : undefined,
    chapters,
})

/**
 * Prepares an episode for playback. An episode that was already listened to
 * opens the "play again?" dialog instead and returns nothing.
 */
export const handlePlayofEpisode = (
    episode: Episode,
    chapters: Chapter[],
    history?: History | null,
): AudioPlayerPlay | undefined => {
    if (history && episode.total_time > 0 && playedFraction(episode, history) >= PLAYED_THRESHOLD) {
        useCommon.getState().setPodcastEpisodeAlreadyPlayed({ podcastEpisode: episode, podcastHistoryItem: history })
        useCommon.getState().setPodcastAlreadyPlayed(true)
        return undefined
    }
    return toPlayable(episode, chapters, history)
}
