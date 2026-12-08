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
            const oldPlayer = { pause: jest.fn() }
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
            const player = { seekTo: jest.fn() }
            const current = recordFor('a', 0)
            useStore.setState({ podcastEpisodeRecord: current, audioPlayer: player as never })

            useStore.getState().setPodcastEpisodeRecord(recordFor('a', 300))

            expect(player.seekTo).toHaveBeenCalledWith(300)
            expect(useStore.getState().podcastEpisodeRecord).toBe(current)
        })

        it('switches to another episode', () => {
            const player = { seekTo: jest.fn() }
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

    describe('player controls', () => {
        it('plays and pauses the loaded player when toggled', () => {
            const player = { play: jest.fn(), pause: jest.fn() }
            useStore.setState({ audioPlayer: player as never, isPlaying: false })

            useStore.getState().togglePlaying()
            expect(player.play).toHaveBeenCalledTimes(1)
            expect(useStore.getState().isPlaying).toBe(true)

            useStore.getState().togglePlaying()
            expect(player.pause).toHaveBeenCalledTimes(1)
            expect(useStore.getState().isPlaying).toBe(false)
        })

        it('remembers the wish to play even before a player exists', () => {
            useStore.getState().togglePlaying()

            expect(useStore.getState().isPlaying).toBe(true)
        })

        it('pauses the previous player when a new one takes over, but not the same one', () => {
            const first = { pause: jest.fn() }
            const second = { pause: jest.fn() }
            useStore.getState().setAudioPlayer(first as never)

            useStore.getState().setAudioPlayer(first as never)
            expect(first.pause).not.toHaveBeenCalled()

            useStore.getState().setAudioPlayer(second as never)
            expect(first.pause).toHaveBeenCalledTimes(1)
            expect(useStore.getState().audioPlayer).toBe(second)
        })

        it('stops and forgets the player, even when pausing throws', () => {
            jest.spyOn(console, 'warn').mockImplementation(() => {})
            const broken = {
                pause: jest.fn(() => {
                    throw new Error('released')
                }),
            }
            useStore.setState({ audioPlayer: broken as never, isPlaying: true })

            useStore.getState().stopAndClearPlayer()

            expect(useStore.getState()).toMatchObject({ audioPlayer: undefined, isPlaying: false })
        })
    })

    describe('authentication', () => {
        it('logging out forgets credentials, tokens and profile but keeps the server', () => {
            useStore.setState({
                serverUrl: 'https://pod.example',
                authType: 'oidc',
                basicAuthUsername: 'anna',
                basicAuthPassword: 'geheim',
                oidcAccessToken: 'a',
                oidcRefreshToken: 'r',
                oidcTokenExpiry: 1,
                userApiKey: 'key',
            })

            useStore.getState().clearAuth()

            expect(useStore.getState()).toMatchObject({
                serverUrl: 'https://pod.example',
                authType: 'none',
                basicAuthUsername: null,
                basicAuthPassword: null,
                oidcAccessToken: null,
                oidcRefreshToken: null,
                oidcTokenExpiry: null,
                userApiKey: null,
                userProfile: null,
            })
        })

        it('takes the api key from the user profile', () => {
            useStore.getState().setUserProfile({ apiKey: 'from-profile' } as never)
            expect(useStore.getState().userApiKey).toBe('from-profile')

            useStore.getState().setUserProfile(null)
            expect(useStore.getState().userApiKey).toBeNull()
        })
    })

    describe('cast session', () => {
        const session = { session_id: 's1', state: 'playing', position_secs: 42, volume: 0.5 } as never

        it('derives the first status from the session', () => {
            useStore.getState().setCastSession(session, 'Wohnzimmer')

            expect(useStore.getState()).toMatchObject({
                castDeviceName: 'Wohnzimmer',
                castStatus: { session_id: 's1', state: 'playing', position_secs: 42, volume: 0.5 },
            })
        })

        it('clears session, device and status together', () => {
            useStore.getState().setCastSession(session)
            expect(useStore.getState().castDeviceName).toBeNull()

            useStore.getState().clearCastSession()

            expect(useStore.getState()).toMatchObject({ castSession: null, castDeviceName: null, castStatus: null })
        })
    })

    it('toggles offline mode', () => {
        useStore.setState({ offlineMode: false })

        useStore.getState().toggleOfflineMode()

        expect(useStore.getState().offlineMode).toBe(true)
    })

    it('restores server and login after an app restart', async () => {
        useStore.getState().setServerUrl('https://pod.example')
        useStore.getState().setAuthType('basic')
        useStore.getState().setBasicAuthUsername('anna')
        useStore.getState().setBasicAuthPassword('geheim')
        // The app is killed: memory is gone, only the SQLite row survives.
        const storage = useStore.persist.getOptions().storage
        const saved = await storage?.getItem('podfetch-storage')
        useStore.setState({ serverUrl: null, authType: 'none', basicAuthUsername: null, basicAuthPassword: null })
        if (saved) await storage?.setItem('podfetch-storage', saved)

        await useStore.persist.rehydrate()

        expect(useStore.getState()).toMatchObject({
            serverUrl: 'https://pod.example',
            authType: 'basic',
            basicAuthUsername: 'anna',
            basicAuthPassword: 'geheim',
        })
    })
})
