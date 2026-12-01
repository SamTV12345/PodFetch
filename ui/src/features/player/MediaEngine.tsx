import useAudioPlayer from './AudioPlayerSlice'
import { useMediaElementSync } from './useMediaElementSync'
import { useMediaSession } from './useMediaSession'
import { usePlayerControls } from './usePlayerControls'
import { usePlayerShortcuts } from './usePlayerShortcuts'

/**
 * Wires the media element that plays everything to the store, the OS media
 * controls and the keyboard. Mounted once, so shortcuts never fire twice.
 */
const MediaEngineHooks = () => {
    const episode = useAudioPlayer((state) => state.loadedPodcastEpisode)?.podcastEpisode
    const podcastName = useAudioPlayer((state) => state.currentPodcast)?.name
    const controls = usePlayerControls()

    useMediaElementSync()
    usePlayerShortcuts(controls)
    useMediaSession(controls, {
        title: episode?.name ?? 'PodFetch',
        artist: podcastName ?? 'Podcast',
        artwork: episode?.local_image_url || '/ui/default.jpg',
    })
    return null
}

export const MediaEngine = () => (
    <>
        {/* The detailed player moves the element into its video slot for video episodes. */}
        <div id="media-player-parking-slot" className="hidden">
            {/* biome-ignore lint/a11y/useMediaCaption: hidden media engine for the player UI; transcripts are shown in the player's transcript tab */}
            <video id="audio-player" crossOrigin="anonymous" playsInline controls={false} className="hidden" />
        </div>
        {/* After the element, so the hooks find it when they first run. */}
        <MediaEngineHooks />
    </>
)
