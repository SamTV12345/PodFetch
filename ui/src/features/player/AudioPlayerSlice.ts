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

const PLAYBACK_RATE_KEY = 'playbackRate'

/** The speed last chosen in this browser, so it survives reloads. */
const storedPlaybackRate = () => {
    try {
        const rate = Number(localStorage.getItem(PLAYBACK_RATE_KEY))
        return Number.isFinite(rate) && rate > 0 ? rate : 1
    } catch {
        return 1
    }
}

const useAudioPlayer = create<AudioPlayerState>()((set, get) => ({
    queue: [],
    currentIndex: undefined,
    replayRequest: undefined,
    isPlaying: false,
    metadata: undefined,
    volume: 100,
    playBackRate: storedPlaybackRate(),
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
    setPlayBackRate: (playBackRate) => {
        try {
            localStorage.setItem(PLAYBACK_RATE_KEY, String(playBackRate))
        } catch {
            // storage unavailable (private mode): the speed holds until reload
        }
        set({ playBackRate })
    },
}))

export default useAudioPlayer
