import { CastButton } from './CastButton'
import { PlayerEpisodeInfo } from './PlayerEpisodeInfo'
import { PlayerProgressBar } from './PlayerProgressBar'
import { PlayerTimeControls } from './PlayerTimeControls'
import { PlayerVolumeSlider } from './PlayerVolumeSlider'
import { useCurrentEpisode } from './queue'
import { usePlayingPodcast } from './usePlayingPodcast'

export const DrawerAudioPlayer = () => {
    const episode = useCurrentEpisode()?.podcastEpisode
    const podcast = usePlayingPodcast()

    return (
        <div
            data-testid="audio-player-bar"
            className="
            fixed bottom-0 left-0 right-0 z-50
            col-span-2 grid
            sm:grid-cols-[10rem_1fr_8rem] md:grid-cols-[16rem_1fr_10rem] lg:grid-cols-[20rem_1fr_12rem]
            justify-items-center sm:justify-items-stretch
            gap-2 sm:gap-4 lg:gap-10
            p-4 lg:pr-8
            ui-surface ui-player-drawer-shadow
        "
        >
            {podcast && <PlayerEpisodeInfo podcast={podcast} podcastEpisode={episode} />}
            <div className="flex flex-col gap-2 w-full">
                <PlayerTimeControls />
                <PlayerProgressBar />
            </div>

            <div className="flex items-center gap-2 w-full">
                <CastButton />
                <PlayerVolumeSlider />
            </div>
        </div>
    )
}
