import { useCurrentEpisode } from './queue'
import { useSleepTimerPause } from './sleepTimer'
import { useMediaElementSync } from './useMediaElementSync'
import { useMediaSession } from './useMediaSession'
import { usePlayerControls } from './usePlayerControls'
import { usePlayerShortcuts } from './usePlayerShortcuts'
import { usePlayingPodcast } from './usePlayingPodcast'

/**
 * Wires the media element to the store, the OS media controls and the
 * keyboard. Mounted once, so shortcuts never fire twice.
 */
export const MediaEngine = () => {
    const episode = useCurrentEpisode()?.podcastEpisode
    const podcast = usePlayingPodcast()
    const controls = usePlayerControls()

    useMediaElementSync()
    usePlayerShortcuts(controls)
    useSleepTimerPause(controls.pause)
    useMediaSession(controls, {
        title: episode?.name ?? 'PodFetch',
        artist: podcast?.name ?? 'Podcast',
        artwork: episode?.local_image_url || '/ui/default.jpg',
    })
    return null
}
