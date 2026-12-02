import useCommon from '@/app/CommonSlice'
import type { components } from '../../../schema'
import type { AudioPlayerPlay } from './AudioPlayerSlice'
import useAudioPlayer from './AudioPlayerSlice'
import { startAudioPlayer } from './audioPlayer'

type Episode = components['schemas']['PodcastEpisodeDto']
type Chapter = components['schemas']['PodcastChapterDto']
type History = components['schemas']['EpisodeDto']
type EpisodeWithHistory = components['schemas']['PodcastEpisodeWithHistory']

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

/**
 * Plays `queue[index]` and makes `queue` what plays next. An episode that was
 * listened to (nearly) to the end starts over, any other where it was left -
 * unless `fromStart` asks to start at the beginning anyway.
 */
export const playFromList = async (queue: EpisodeWithHistory[], index: number, { fromStart = false } = {}) => {
    const item = queue[index]
    if (!item) {
        return
    }
    const { setQueue, setCurrentPodcastEpisode, setMetadata } = useAudioPlayer.getState()
    const duration = item.podcastEpisode.total_time
    const finished = playedFraction(item.podcastEpisode, item.podcastHistoryItem) >= PLAYED_THRESHOLD
    const startPosition = fromStart || finished ? 0 : (item.podcastHistoryItem?.position ?? 0)

    setQueue(queue)
    setCurrentPodcastEpisode(index)
    setMetadata({
        currentTime: startPosition,
        duration,
        percentage: duration > 0 ? (startPosition / duration) * 100 : 0,
    })
    await startAudioPlayer(item.podcastEpisode.local_url, startPosition)
}
