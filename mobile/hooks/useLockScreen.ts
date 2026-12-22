import { type AudioPlayer, setAudioModeAsync } from 'expo-audio'
import { useEffect } from 'react'
import type { components } from '@/schema'
import { useStore } from '@/store/store'
import { log } from '@/utils/log'

type EpisodeRecord = components['schemas']['PodcastWatchedEpisodeModelWithPodcastEpisode']

/** What the lock screen shows for an episode. */
export const lockScreenMetadata = ({ podcastEpisode, podcast }: EpisodeRecord) => {
    // The native side refuses anything that is not a URL, an empty string too.
    const artworkUrl = [podcastEpisode.local_image_url, podcast?.image_url].find((url) =>
        /^(https?|file):\/\//.test(url ?? ''),
    )
    return { title: podcastEpisode.name, artist: podcast?.name, ...(artworkUrl && { artworkUrl }) }
}

/** Shows the player on the lock screen, which on Android also keeps the app playing in the background. */
export const showOnLockScreen = (player: AudioPlayer, record: EpisodeRecord) =>
    player.setActiveForLockScreen(true, lockScreenMetadata(record), { showSeekForward: true, showSeekBackward: true })

/**
 * Lets the sound go on when the screen locks or another app comes to the
 * front. By default expo-audio pauses then. Lock screen controls need
 * exclusive audio focus, so other apps pause while an episode plays.
 */
export const useBackgroundAudio = (player: AudioPlayer) => {
    const isCasting = useStore((state) => Boolean(state.castSession))

    useEffect(() => {
        setAudioModeAsync({
            playsInSilentMode: true,
            shouldPlayInBackground: true,
            interruptionMode: 'doNotMix',
        }).catch(log.error)
    }, [])

    // While casting, the phone plays nothing: its controls would do nothing useful.
    useEffect(() => {
        if (isCasting) player.clearLockScreenControls()
    }, [isCasting, player])
}
