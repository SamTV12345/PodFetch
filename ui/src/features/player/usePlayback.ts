import { useQueryClient } from '@tanstack/react-query'
import useAudioPlayer from './AudioPlayerSlice'
import { loadAndPlay } from './media'
import { useMediaElement } from './PlayerProvider'
import { type StartAt, startPosition } from './playback'
import { cacheQueue, getQueuedEpisode, type QueuedEpisode } from './queue'

/** Starts playback; the one way episodes get into the player. */
export const usePlayback = () => {
    const media = useMediaElement()
    const queryClient = useQueryClient()

    /** Plays the queued episode at `index` of the ids in `queue`. */
    const playQueued = async (queue: string[], index: number, at: StartAt) => {
        const item = getQueuedEpisode(queryClient, queue[index])
        if (!item) {
            return
        }
        const position = startPosition(item, at)
        const player = useAudioPlayer.getState()
        if (position === 'ask') {
            player.setReplayRequest({ queue, index })
            return
        }
        const duration = item.podcastEpisode.total_time
        player.setReplayRequest(undefined)
        player.setQueue(queue, index)
        player.setMetadata({
            currentTime: position,
            duration,
            percentage: duration > 0 ? (position / duration) * 100 : 0,
        })
        await loadAndPlay(media, item.podcastEpisode.local_url, position)
    }

    /**
     * Plays `episodes[index]` and makes `episodes` what plays next. By default
     * it continues where the episode was left.
     */
    const playList = (episodes: QueuedEpisode[], index: number, at: StartAt = 'resume') => {
        cacheQueue(queryClient, episodes)
        return playQueued(
            episodes.map((episode) => episode.podcastEpisode.episode_id),
            index,
            at,
        )
    }

    return {
        playList,
        playQueued,
        /**
         * Plays a single episode, e.g. from a chapter or a transcript line. A
         * position in the episode that is already loaded just seeks there.
         */
        playEpisode: async (episode: QueuedEpisode, at: StartAt = 'resume') => {
            const { queue, currentIndex } = useAudioPlayer.getState()
            const isLoaded = currentIndex !== undefined && queue[currentIndex] === episode.podcastEpisode.episode_id
            if (isLoaded && typeof at === 'object') {
                media.currentTime = at.seconds
                useAudioPlayer.getState().setCurrentTimeUpdate(at.seconds)
                await media.play().catch(() => {})
                return
            }
            await playList([episode], 0, at)
        },
    }
}
