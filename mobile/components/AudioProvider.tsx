import { useQuery } from '@tanstack/react-query'
import { useAudioPlayer, useAudioPlayerStatus } from 'expo-audio'
import { type ReactNode, useEffect, useRef } from 'react'
import { offlineKeys } from '@/hooks/offlineKeys'
import { useSkipSegments } from '@/hooks/useSkipSegments'
import { downloadManager } from '@/store/downloadManager'
import { useStore } from '@/store/store'
import { syncService } from '@/store/syncService'
import { log } from '@/utils/log'
import { remoteMediaUrl } from '@/utils/mediaUrl'

/** Progress is saved (and synced when online) at most this often while playing. */
const SAVE_INTERVAL_MS = 10_000
/** expo-audio needs a moment after loading a source before it can seek and play. */
const START_DELAY_MS = 100

/**
 * The app's single audio player, mounted once in the root layout. Plays the
 * selected episode - the downloaded file if there is one - from where it was
 * left, skips ads and other segments the user doesn't want to hear, and
 * saves the progress on the device and the server.
 */
export const AudioProvider = ({ children }: { children: ReactNode }) => {
    const episode = useStore((state) => state.podcastEpisodeRecord?.podcastEpisode)
    const setAudioPlayer = useStore((state) => state.setAudioPlayer)
    const setAudioProgress = useStore((state) => state.setAudioProgress)
    const setIsPlaying = useStore((state) => state.setIsPlaying)
    const serverUrl = useStore((state) => state.serverUrl)
    const apiKey = useStore((state) => (state.authType === 'basic' ? state.userApiKey : null))
    const lastStartedUrl = useRef<string | null>(null)
    const lastSave = useRef(0)

    // Keyed by episode: switching quickly can't let an older lookup win.
    const { data: audioUrl = '' } = useQuery({
        queryKey: [...offlineKeys.all, 'playback-url', episode?.episode_id, episode?.local_url, serverUrl, apiKey],
        queryFn: async () => {
            if (!episode) return ''
            const localPath = await downloadManager.getLocalPath(episode.episode_id)
            if (localPath) log.debug('Using local downloaded file:', localPath)
            return localPath ?? remoteMediaUrl(episode, serverUrl, apiKey)
        },
        enabled: Boolean(episode),
    })

    const player = useAudioPlayer(audioUrl)
    const status = useAudioPlayerStatus(player)

    useSkipSegments(player, status.currentTime, episode?.id)

    // The store hands the player to the controls; it pauses a previous one.
    useEffect(() => {
        if (audioUrl) setAudioPlayer(player)
    }, [audioUrl, player, setAudioPlayer])

    // Start each new source once, at the saved position.
    useEffect(() => {
        if (!audioUrl || lastStartedUrl.current === audioUrl) return
        const timer = setTimeout(() => {
            lastStartedUrl.current = audioUrl
            const position = useStore.getState().podcastEpisodeRecord?.episode?.position ?? 0
            if (position > 0) player.seekTo(position)
            player.play()
            setIsPlaying(true)
        }, START_DELAY_MS)
        return () => clearTimeout(timer)
    }, [audioUrl, player, setIsPlaying])

    useEffect(() => {
        if (status.duration <= 0) return
        setAudioProgress((status.currentTime / status.duration) * 100)

        const now = Date.now()
        if (!episode || now - lastSave.current < SAVE_INTERVAL_MS) return
        lastSave.current = now
        syncService.saveWatchProgress(episode, status.currentTime * 1000, status.duration * 1000).catch(log.error)
    }, [status.currentTime, status.duration, episode, setAudioProgress])

    return <>{children}</>
}
