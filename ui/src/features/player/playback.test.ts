import { describe, expect, it } from 'vitest'
import type { components } from '../../../schema'
import { anEpisode } from '../../../test/fixtures'
import { isFinished, playedFraction, startPosition } from './playback'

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

describe('startPosition', () => {
    const halfway = anEpisode({ total_time: 600 }, historyAt(300))
    const finished = anEpisode({ total_time: 600 }, historyAt(590))
    const fresh = anEpisode({ total_time: 600 })

    it('continues where the episode was left', () => {
        expect(startPosition(halfway, 'resume')).toBe(300)
        expect(startPosition(fresh, 'resume')).toBe(0)
    })

    it('asks before replaying a finished episode, unless told to start over', () => {
        expect(isFinished(finished)).toBe(true)
        expect(startPosition(finished, 'resume')).toBe('ask')
        expect(startPosition(finished, 'resume-or-restart')).toBe(0)
        expect(startPosition(halfway, 'resume-or-restart')).toBe(300)
    })

    it('honors an explicit start', () => {
        expect(startPosition(halfway, 'start')).toBe(0)
        expect(startPosition(finished, { seconds: 42 })).toBe(42)
    })
})
