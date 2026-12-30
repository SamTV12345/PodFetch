import { type AudioStatus, useAudioPlayer, useAudioPlayerStatus } from 'expo-audio'
import { type ReactNode, useEffect, useEffectEvent, useRef, useState } from 'react'
import { Platform } from 'react-native'
import { useAutoAdvance } from '@/hooks/useAutoAdvance'
import { showOnLockScreen, useBackgroundAudio } from '@/hooks/useLockScreen'
import { usePlaybackUrl } from '@/hooks/usePlaybackUrl'
import { useSkipSegments } from '@/hooks/useSkipSegments'
import { useSleepTimerPause } from '@/hooks/useSleepTimer'
import type { components } from '@/schema'
import { useStore } from '@/store/store'
import { syncService } from '@/store/syncService'
import { log } from '@/utils/log'

type EpisodeRecord = components['schemas']['PodcastWatchedEpisodeModelWithPodcastEpisode']

/** Progress is saved (and synced when online) at most this often while playing. */
const SAVE_INTERVAL_MS = 10_000
/** iOS needs a moment after loading a source before it can seek and play. */
const START_DELAY_MS = 100

/**
 * The app's single audio player, mounted once in the root layout. Plays the
 * selected episode - the downloaded file if there is one - from where it was
 * left, skips ads and other segments the user doesn't want to hear, and
 * saves the progress on the device and the server.
 *
 * One player loads every episode: a new player per episode would give up the
 * lock screen, and Android may refuse to take it back in the background.
 */
export const AudioProvider = ({ children }: { children: ReactNode }) => {
    const record = useStore((state) => state.podcastEpisodeRecord)
    const episode = record?.podcastEpisode
    const setAudioPlayer = useStore((state) => state.setAudioPlayer)
    const setAudioProgress = useStore((state) => state.setAudioProgress)
    const setIsPlaying = useStore((state) => state.setIsPlaying)
    const playbackRate = useStore((state) => state.playbackRate)
    const loadedUrl = useRef<string | null>(null)
    const lastSave = useRef(0)
    /** What was started last, and the player's status from before that. */
    const [started, setStarted] = useState<{ record: EpisodeRecord; before: AudioStatus } | null>(null)

    const audioUrl = usePlaybackUrl()

    const player = useAudioPlayer(null)
    const playerStatus = useAudioPlayerStatus(player)
    // Until the player reports again, its status is about the previous episode.
    const status = started?.record === record && started?.before !== playerStatus ? playerStatus : null

    useBackgroundAudio(player)
    useSkipSegments(player, status?.currentTime ?? 0, episode?.id)
    useAutoAdvance(playerStatus)
    useSleepTimerPause(player, playerStatus)

    useEffect(() => {
        player.setPlaybackRate(playbackRate)
    }, [player, playbackRate])

    const load = useEffectEvent((next: EpisodeRecord, url: string) => {
        if (loadedUrl.current !== url) player.replace(url)
        loadedUrl.current = url
        setAudioPlayer(player)
        setStarted({ record: next, before: playerStatus })
    })

    // Start each selected episode once, at the saved position.
    useEffect(() => {
        if (!audioUrl || !record) return
        load(record, audioUrl)
        const start = () => {
            const position = record.episode?.position ?? 0
            if (position > 0) player.seekTo(position)
            player.play()
            setIsPlaying(true)
            showOnLockScreen(player, record)
        }
        // Android queues the calls itself, and runs no timers while the app is in the background.
        if (Platform.OS === 'android') {
            start()
            return
        }
        const timer = setTimeout(start, START_DELAY_MS)
        return () => clearTimeout(timer)
    }, [audioUrl, record, player, setIsPlaying])

    // The lock screen, headphones or a phone call can pause and resume, too.
    const playing = status?.playing ?? false
    const wasPlaying = useRef(false)
    useEffect(() => {
        if (playing === wasPlaying.current) return
        wasPlaying.current = playing
        if (status) setIsPlaying(playing)
    }, [playing, status, setIsPlaying])

    useEffect(() => {
        if (!status || status.duration <= 0) return
        setAudioProgress((status.currentTime / status.duration) * 100)

        const now = Date.now()
        if (!episode || now - lastSave.current < SAVE_INTERVAL_MS) return
        lastSave.current = now
        syncService.saveWatchProgress(episode, status.currentTime * 1000, status.duration * 1000).catch(log.error)
    }, [status, episode, setAudioProgress])

    // The last regular save is up to ten seconds old. The end itself counts:
    // it takes the episode off the waiting list.
    const saveEnd = useEffectEvent(() => {
        if (!episode || !status || status.duration <= 0) return
        const end = status.duration * 1000
        syncService.saveWatchProgress(episode, end, end).catch(log.error)
    })
    const finished = status?.didJustFinish ?? false
    useEffect(() => {
        if (finished) saveEnd()
    }, [finished])

    return <>{children}</>
}
