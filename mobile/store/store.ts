import type { AudioPlayer } from 'expo-audio'
import * as SQLite from 'expo-sqlite'
import { create } from 'zustand'
import { createJSONStorage, persist } from 'zustand/middleware'
import type { components } from '@/schema'
import type { LibrarySort } from '@/utils/library'
import { log } from '@/utils/log'
import { listenedFraction } from '@/utils/progress'

export type AuthType = 'none' | 'basic' | 'oidc'
export type ThemePreference = 'system' | 'light' | 'dark'
export type LibraryView = { sort: LibrarySort; showTitles: boolean }

type EpisodeRecord = components['schemas']['PodcastWatchedEpisodeModelWithPodcastEpisode']

/** An episode of a list, as the server sends it, with its podcast where the list knows it. */
export type QueueItem = components['schemas']['PodcastEpisodeWithHistory'] & {
    podcast?: components['schemas']['PodcastDto']
}

/** What the player loads for an episode; without a history it starts at 0. */
const recordOf = ({ podcastEpisode, podcast, podcastHistoryItem }: QueueItem): EpisodeRecord => ({
    podcastEpisode,
    podcast: podcast || ({} as components['schemas']['PodcastDto']),
    episode: podcastHistoryItem || {
        podcast: podcast?.rssfeed || '',
        episode: podcastEpisode.url,
        timestamp: new Date().toISOString(),
        guid: podcastEpisode.guid,
        action: 'play',
        started: 0,
        position: 0,
        total: podcastEpisode.total_time,
        device: 'mobile',
    },
})

/** A finished episode starts over when a list reaches it, instead of ending at once. */
const fromStartIfFinished = (item: QueueItem): QueueItem =>
    listenedFraction(item.podcastHistoryItem, item.podcastEpisode.total_time) >= 0.95
        ? { ...item, podcastHistoryItem: null }
        : item

type ZustandStore = {
    podcastEpisodeRecord: components['schemas']['PodcastWatchedEpisodeModelWithPodcastEpisode'] | undefined
    setPodcastEpisodeRecord: (comp: components['schemas']['PodcastWatchedEpisodeModelWithPodcastEpisode']) => void
    playEpisode: (
        episode: components['schemas']['PodcastEpisodeDto'],
        podcast?: components['schemas']['PodcastDto'],
        history?: components['schemas']['EpisodeDto'] | null,
    ) => void
    /** The episodes that play after the current one. */
    upNext: QueueItem[]
    /** Plays the episode at `index`; the rest of the list follows. */
    playList: (items: QueueItem[], index: number) => void
    /** Goes on with the first episode of `upNext`, if there is one. */
    playNext: () => void
    audioPlayer: AudioPlayer | undefined
    setAudioPlayer: (player: AudioPlayer) => void
    stopAndClearPlayer: () => void
    isPlaying: boolean
    setIsPlaying: (playing: boolean) => void
    togglePlaying: () => void
    audioProgress: number
    setAudioProgress: (progress: number) => void
    /** How fast episodes play, 1 is normal. */
    playbackRate: number
    setPlaybackRate: (rate: number) => void
    // Server URL configuration
    serverUrl: string | null
    setServerUrl: (url: string) => void
    clearServerUrl: () => void
    // Authentication
    authType: AuthType
    setAuthType: (type: AuthType) => void
    authToken: string | null
    setAuthToken: (token: string | null) => void
    // Basic Auth credentials
    basicAuthUsername: string | null
    setBasicAuthUsername: (username: string | null) => void
    basicAuthPassword: string | null
    setBasicAuthPassword: (password: string | null) => void
    // OIDC tokens
    oidcAccessToken: string | null
    setOidcAccessToken: (token: string | null) => void
    oidcRefreshToken: string | null
    setOidcRefreshToken: (token: string | null) => void
    oidcTokenExpiry: number | null
    setOidcTokenExpiry: (expiry: number | null) => void
    serverConfig: components['schemas']['ConfigModel'] | null
    setServerConfig: (config: components['schemas']['ConfigModel'] | null) => void
    clearAuth: () => void
    // User profile
    userApiKey: string | null
    setUserApiKey: (apiKey: string | null) => void
    userProfile: components['schemas']['UserWithApiKey'] | null
    setUserProfile: (profile: components['schemas']['UserWithApiKey'] | null) => void
    // Offline mode
    offlineMode: boolean
    setOfflineMode: (enabled: boolean) => void
    toggleOfflineMode: () => void
    // Appearance
    themePreference: ThemePreference
    /** How the library shows the podcasts. */
    libraryView: LibraryView
    setLibraryView: (change: Partial<LibraryView>) => void
    setThemePreference: (preference: ThemePreference) => void
    // Cast session
    castSession: components['schemas']['CastSessionResponse'] | null
    castDeviceName: string | null
    castStatus: components['schemas']['CastStatusResponse'] | null
    setCastSession: (session: components['schemas']['CastSessionResponse'] | null, deviceName?: string | null) => void
    setCastStatus: (status: components['schemas']['CastStatusResponse'] | null) => void
    clearCastSession: () => void
}

const db = SQLite.openDatabaseSync('podfetch.db')

db.execSync('CREATE TABLE IF NOT EXISTS storage (name TEXT PRIMARY KEY, value TEXT)')

class MVCStore {
    getItem(name: string) {
        const result = db.getFirstSync<{ value: string }>('SELECT value FROM storage WHERE name = ?', [name])
        return result?.value ?? null
    }
    setItem(name: string, value: string) {
        db.runSync('INSERT INTO storage (name, value) VALUES (?, ?) ON CONFLICT (name) DO UPDATE SET value = ?', [
            name,
            value,
            value,
        ])
    }
    removeItem(name: string) {
        db.runSync('DELETE FROM storage WHERE name = ?', [name])
    }
}

export const useStore = create<ZustandStore>()(
    persist(
        (set, get) => ({
            podcastEpisodeRecord: undefined,
            setPodcastEpisodeRecord: (e) => {
                const podcastEpisodeRecord = get().podcastEpisodeRecord
                const audioPlayer = get().audioPlayer
                if (
                    podcastEpisodeRecord &&
                    podcastEpisodeRecord.podcastEpisode.episode_id === e.podcastEpisode.episode_id &&
                    audioPlayer
                ) {
                    // Use position from episode object (in seconds) for seeking
                    const position = e.episode?.position ?? 0
                    audioPlayer.seekTo(position)
                    return
                }
                set({ podcastEpisodeRecord: e, upNext: [] })
            },
            playEpisode: (episode, podcast, history) =>
                get().playList([{ podcastEpisode: episode, podcast, podcastHistoryItem: history }], 0),
            upNext: [],
            playList: (items, index) => {
                const item = items[index]
                if (!item) return
                const oldPlayer = get().audioPlayer
                if (oldPlayer) {
                    try {
                        oldPlayer.pause()
                    } catch (e) {
                        log.warn('Error stopping old player:', e)
                    }
                }
                set({
                    podcastEpisodeRecord: recordOf(item),
                    upNext: items.slice(index + 1),
                    audioPlayer: undefined,
                    isPlaying: false,
                })
            },
            playNext: () => {
                const [next, ...rest] = get().upNext
                if (next) get().playList([fromStartIfFinished(next), ...rest], 0)
            },
            audioPlayer: undefined,
            setAudioPlayer: (player) => {
                const oldPlayer = get().audioPlayer
                if (oldPlayer && oldPlayer !== player) {
                    try {
                        oldPlayer.pause()
                    } catch (e) {
                        log.warn('Error stopping old player:', e)
                    }
                }
                set({ audioPlayer: player })
            },
            stopAndClearPlayer: () => {
                const player = get().audioPlayer
                if (player) {
                    try {
                        player.pause()
                    } catch (e) {
                        log.warn('Error stopping player:', e)
                    }
                }
                set({ audioPlayer: undefined, isPlaying: false })
            },
            isPlaying: false,
            setIsPlaying: (playing) => set({ isPlaying: playing }),
            togglePlaying: () => {
                const playing = !get().isPlaying
                const audioPlayer = get().audioPlayer
                set({ isPlaying: playing })
                if (playing && audioPlayer) {
                    audioPlayer.play()
                } else if (!playing && audioPlayer) {
                    audioPlayer.pause()
                }
            },
            audioProgress: 0,
            setAudioProgress: (progress) => set({ audioProgress: progress }),
            playbackRate: 1,
            setPlaybackRate: (rate) => set({ playbackRate: rate }),
            serverUrl: null,
            setServerUrl: (url) => set({ serverUrl: url }),
            clearServerUrl: () => set({ serverUrl: null }),
            // Authentication
            authType: 'none' as AuthType,
            setAuthType: (type) => set({ authType: type }),
            authToken: null,
            setAuthToken: (token) => set({ authToken: token }),
            // Basic Auth credentials
            basicAuthUsername: null,
            setBasicAuthUsername: (username) => set({ basicAuthUsername: username }),
            basicAuthPassword: null,
            setBasicAuthPassword: (password) => set({ basicAuthPassword: password }),
            // OIDC tokens
            oidcAccessToken: null,
            setOidcAccessToken: (token) => set({ oidcAccessToken: token }),
            oidcRefreshToken: null,
            setOidcRefreshToken: (token) => set({ oidcRefreshToken: token }),
            oidcTokenExpiry: null,
            setOidcTokenExpiry: (expiry) => set({ oidcTokenExpiry: expiry }),
            // Server config
            serverConfig: null,
            setServerConfig: (config) => set({ serverConfig: config }),
            clearAuth: () =>
                set({
                    authType: 'none',
                    authToken: null,
                    basicAuthUsername: null,
                    basicAuthPassword: null,
                    oidcAccessToken: null,
                    oidcRefreshToken: null,
                    oidcTokenExpiry: null,
                    serverConfig: null,
                    userApiKey: null,
                    userProfile: null,
                }),
            // User profile
            userApiKey: null,
            setUserApiKey: (apiKey) => set({ userApiKey: apiKey }),
            userProfile: null,
            setUserProfile: (profile) =>
                set({
                    userProfile: profile,
                    userApiKey: profile?.apiKey ?? null,
                }),
            // Offline mode
            offlineMode: false,
            setOfflineMode: (enabled) => set({ offlineMode: enabled }),
            toggleOfflineMode: () => set((state) => ({ offlineMode: !state.offlineMode })),
            // Appearance
            themePreference: 'system',
            libraryView: { sort: 'name', showTitles: true },
            setLibraryView: (change) => set((state) => ({ libraryView: { ...state.libraryView, ...change } })),
            setThemePreference: (preference) => set({ themePreference: preference }),
            // Cast session
            castSession: null,
            castDeviceName: null,
            castStatus: null,
            setCastSession: (session, deviceName) =>
                set({
                    castSession: session,
                    castDeviceName: deviceName ?? null,
                    castStatus: session
                        ? {
                              session_id: session.session_id,
                              state: session.state,
                              position_secs: session.position_secs,
                              volume: session.volume,
                          }
                        : null,
                }),
            setCastStatus: (status) => set({ castStatus: status }),
            clearCastSession: () => set({ castSession: null, castDeviceName: null, castStatus: null }),
        }),
        {
            name: 'podfetch-storage', // name of the item in the storage (must be unique)
            storage: createJSONStorage(() => new MVCStore()),
            // Only persist serializable fields
            partialize: (state) => ({
                serverUrl: state.serverUrl,
                offlineMode: state.offlineMode,
                themePreference: state.themePreference,
                libraryView: state.libraryView,
                playbackRate: state.playbackRate,
                authType: state.authType,
                basicAuthUsername: state.basicAuthUsername,
                basicAuthPassword: state.basicAuthPassword,
                oidcAccessToken: state.oidcAccessToken,
                oidcRefreshToken: state.oidcRefreshToken,
                oidcTokenExpiry: state.oidcTokenExpiry,
                serverConfig: state.serverConfig,
                userApiKey: state.userApiKey,
                userProfile: state.userProfile,
            }),
        },
    ),
)
