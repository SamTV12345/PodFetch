import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { components } from '@/schema'
import { useStore } from './store'

type Episode = components['schemas']['PodcastEpisodeDto']
type Podcast = components['schemas']['PodcastDto']
type Record = components['schemas']['PodcastWatchedEpisodeModelWithPodcastEpisode']

const episode = (id: string, localUrl = `/files/${id}.mp3`) =>
    ({ episode_id: id, url: `https://feed/${id}.mp3`, local_url: localUrl, guid: id, total_time: 600 }) as Episode

const podcast = { id: 7, rssfeed: 'https://feed/rss' } as unknown as Podcast

describe('store', () => {
    beforeEach(() => {
        useStore.setState({ podcastEpisodeRecord: undefined, audioPlayer: undefined, isPlaying: false })
    })

    describe('playEpisode', () => {
        it('pauses the old player and starts the episode from its history', () => {
            const oldPlayer = { pause: vi.fn() }
            useStore.setState({ audioPlayer: oldPlayer as never, isPlaying: true })
            const history = { position: 120, total: 600 } as components['schemas']['EpisodeDto']

            useStore.getState().playEpisode(episode('a'), podcast, history)

            const state = useStore.getState()
            expect(oldPlayer.pause).toHaveBeenCalled()
            expect(state.audioPlayer).toBeUndefined()
            expect(state.isPlaying).toBe(false)
            expect(state.podcastEpisodeRecord?.podcastEpisode.episode_id).toBe('a')
            expect(state.podcastEpisodeRecord?.episode.position).toBe(120)
        })

        it('starts from the beginning without a history', () => {
            useStore.getState().playEpisode(episode('a'), podcast)

            const record = useStore.getState().podcastEpisodeRecord
            expect(record?.episode.position).toBe(0)
            expect(record?.episode.podcast).toBe('https://feed/rss')
            expect(record?.episode.total).toBe(600)
        })
    })

    describe('setPodcastEpisodeRecord', () => {
        const recordFor = (id: string, position: number) =>
            ({ podcastEpisode: episode(id), podcast, episode: { position } }) as unknown as Record

        it('seeks instead of reloading when the same episode is already loaded', () => {
            const player = { seekTo: vi.fn() }
            const current = recordFor('a', 0)
            useStore.setState({ podcastEpisodeRecord: current, audioPlayer: player as never })

            useStore.getState().setPodcastEpisodeRecord(recordFor('a', 300))

            expect(player.seekTo).toHaveBeenCalledWith(300)
            expect(useStore.getState().podcastEpisodeRecord).toBe(current)
        })

        it('switches to another episode', () => {
            const player = { seekTo: vi.fn() }
            useStore.setState({ podcastEpisodeRecord: recordFor('a', 0), audioPlayer: player as never })
            const next = recordFor('b', 0)

            useStore.getState().setPodcastEpisodeRecord(next)

            expect(player.seekTo).not.toHaveBeenCalled()
            expect(useStore.getState().podcastEpisodeRecord).toBe(next)
        })
    })

    it('saves the theme preference', async () => {
        useStore.getState().setThemePreference('dark')

        const saved = await useStore.persist.getOptions().storage?.getItem('podfetch-storage')

        expect(saved?.state).toMatchObject({ themePreference: 'dark' })
    })

    it('does not persist the playing episode or the player', () => {
        const persisted = useStore.persist.getOptions().partialize?.(useStore.getState()) as object
        expect(persisted).toHaveProperty('themePreference')
        expect(persisted).not.toHaveProperty('podcastEpisodeRecord')
        expect(persisted).not.toHaveProperty('audioPlayer')
    })
})
