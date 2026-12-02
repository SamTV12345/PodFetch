import { create } from 'zustand'

type AudioMetadata = {
    currentTime: number
    duration: number
    percentage: number
}

/** Client state of the player. The episodes themselves are in the query cache (see queue.ts). */
type AudioPlayerState = {
    /** Ids of what plays next: the list the current episode was started from. */
    queue: string[]
    currentIndex: number | undefined
    /** An episode that was listened to the end; the replay dialog asks before playing it again. */
    replayRequest: { queue: string[]; index: number } | undefined
    isPlaying: boolean
    metadata: AudioMetadata | undefined
    volume: number
    playBackRate: number
    setQueue: (queue: string[], currentIndex: number) => void
    setReplayRequest: (replayRequest: AudioPlayerState['replayRequest']) => void
    setPlaying: (isPlaying: boolean) => void
    setMetadata: (metadata: AudioMetadata) => void
    setCurrentTimeUpdate: (currentTime: number) => void
    setVolume: (volume: number) => void
    setPlayBackRate: (playBackRate: number) => void
}

const useAudioPlayer = create<AudioPlayerState>()((set, get) => ({
    queue: [],
    currentIndex: undefined,
    replayRequest: undefined,
    isPlaying: false,
    metadata: undefined,
    volume: 100,
    playBackRate: 1,
    setQueue: (queue, currentIndex) => set({ queue, currentIndex }),
    setReplayRequest: (replayRequest) => set({ replayRequest }),
    setPlaying: (isPlaying) => set({ isPlaying }),
    setMetadata: (metadata) => set({ metadata }),
    setCurrentTimeUpdate: (currentTime) => {
        const metadata = get().metadata
        if (metadata) {
            const percentage = metadata.duration > 0 ? (currentTime / metadata.duration) * 100 : 0
            set({ metadata: { ...metadata, currentTime, percentage } })
        }
    },
    setVolume: (volume) => set({ volume }),
    setPlayBackRate: (playBackRate) => set({ playBackRate }),
}))

export default useAudioPlayer
