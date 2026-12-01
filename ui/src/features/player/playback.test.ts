import { describe, expect, it } from 'vitest'
import useCommon from '@/app/CommonSlice'
import type { components } from '../../../schema'
import { anEpisode } from '../../../test/fixtures'
import useAudioPlayer from './AudioPlayerSlice'
import { handlePlayofEpisode, playedFraction, playFromList } from './playback'

const episode = anEpisode({ total_time: 600 }).podcastEpisode
function historyAt(position: number | null): components['schemas']['EpisodeDto'] {
    return {
        action: 'play',
        device: 'webview',
        episode: episode.episode_id,
        podcast: episode.podcast_id,
        position,
        started: 0,
        timestamp: '2026-01-01T00:00:00Z',
    }
}

describe('playedFraction', () => {
    it('is the share listened to, between 0 and 1', () => {
        expect(playedFraction(episode, historyAt(150))).toBe(0.25)
        expect(playedFraction(episode, historyAt(900))).toBe(1)
        expect(playedFraction(episode, undefined)).toBe(0)
        expect(playedFraction({ ...episode, total_time: 0 }, historyAt(10))).toBe(0)
    })
})

describe('handlePlayofEpisode', () => {
    it('loads an episode at its saved position', () => {
        expect(handlePlayofEpisode(episode, [], historyAt(150))?.podcastHistoryItem?.position).toBe(150)
        expect(handlePlayofEpisode(episode, [], historyAt(null))?.podcastHistoryItem?.position).toBe(0)
        expect(handlePlayofEpisode(episode, [], undefined)?.podcastHistoryItem).toBeUndefined()
    })

    it('asks before replaying an episode that was listened to', () => {
        useCommon.setState({ podcastAlreadyPlayed: false })

        expect(handlePlayofEpisode(episode, [], historyAt(590))).toBeUndefined()
        expect(useCommon.getState().podcastAlreadyPlayed).toBe(true)
    })
})

describe('playFromList', () => {
    const queue = [
        anEpisode({ episode_id: 'a', total_time: 600 }, historyAt(120)),
        anEpisode({ episode_id: 'b', total_time: 600 }, historyAt(595)),
    ]

    it('queues the list and starts where the episode was left', async () => {
        await playFromList(queue, 0)

        const state = useAudioPlayer.getState()
        expect(state.queue).toBe(queue)
        expect(state.currentPodcastEpisodeIndex).toBe(0)
        expect(state.metadata?.currentTime).toBe(120)
    })

    it('starts a finished episode, or one asked to restart, at the beginning', async () => {
        await playFromList(queue, 1)
        expect(useAudioPlayer.getState().metadata?.currentTime).toBe(0)

        await playFromList(queue, 0, { fromStart: true })
        expect(useAudioPlayer.getState().metadata?.currentTime).toBe(0)
    })
})
