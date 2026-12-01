import { create } from 'zustand'
import type { components } from '../../../schema'

type AudioMetadata = {
    currentTime: number
    duration: number
    percentage: number
}

export type AudioPlayerPlay = components['schemas']['PodcastEpisodeWithHistory'] & {
    chapters: components['schemas']['PodcastChapterDto'][]
}

type EpisodeWithHistory = components['schemas']['PodcastEpisodeWithHistory']

type AudioPlayerProps = {
    /** What plays next: the list the current episode was started from. */
    queue: EpisodeWithHistory[]
    isPlaying: boolean
    currentPodcastEpisodeIndex: number | undefined
    currentPodcast: components['schemas']['PodcastDto'] | undefined
    metadata: AudioMetadata | undefined
    volume: number
    loadedPodcastEpisode?: AudioPlayerPlay
    playBackRate: number
    setQueue: (queue: EpisodeWithHistory[]) => void
    /** Applies a change to a queued episode (e.g. it finished downloading). */
    patchQueuedEpisode: (episodeId: string, update: (episode: EpisodeWithHistory) => EpisodeWithHistory) => void
    setPlaying: (isPlaying: boolean) => void
    setCurrentPodcastEpisode: (currentPodcastEpisode: number) => void
    setMetadata: (metadata: AudioMetadata) => void
    setCurrentTimeUpdate: (currentTime: number) => void
    setCurrentTimeUpdatePercentage: (percentage: number) => void
    setCurrentPodcast: (currentPodcast: components['schemas']['PodcastDto']) => void
    setVolume: (volume: number) => void
    setPlayBackRate: (playBackRate: number) => void
}

const useAudioPlayer = create<AudioPlayerProps>()((set, get) => ({
    queue: [],
    setQueue: (queue) => set({ queue }),
    patchQueuedEpisode: (episodeId, update) => {
        const { queue } = get()
        if (queue.some((e) => e.podcastEpisode.episode_id === episodeId)) {
            set({ queue: queue.map((e) => (e.podcastEpisode.episode_id === episodeId ? update(e) : e)) })
        }
    },
    isPlaying: false,
    currentPodcastEpisodeIndex: undefined,
    loadedPodcastEpisode: undefined,
    currentPodcast: undefined,
    metadata: undefined,
    volume: 100,
    playBackRate: 1,
    setPlaying: (isPlaying: boolean) => set({ isPlaying }),
    setCurrentPodcastEpisode: (currentPodcastEpisode) => set({ currentPodcastEpisodeIndex: currentPodcastEpisode }),
    setMetadata: (metadata: AudioMetadata) => set({ metadata }),
    setCurrentTimeUpdate: (currentTime: number) => {
        const metadata = get().metadata
        if (metadata) {
            const percentage = metadata.duration > 0 ? (currentTime / metadata.duration) * 100 : 0
            set({ metadata: { ...metadata, currentTime, percentage } })
        }
    },
    setCurrentTimeUpdatePercentage: (percentage: number) => {
        const metadata = get().metadata
        if (metadata) {
            const currentTime = metadata.duration > 0 ? (percentage / 100) * metadata.duration : 0
            set({ metadata: { ...metadata, percentage, currentTime } })
        }
    },
    setCurrentPodcast: (currentPodcast: components['schemas']['PodcastDto']) => set({ currentPodcast }),
    setVolume: (volume: number) => set({ volume }),
    setPlayBackRate: (playBackRate: number) => set({ playBackRate }),
}))

export default useAudioPlayer
