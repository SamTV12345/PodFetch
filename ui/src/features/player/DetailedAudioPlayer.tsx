import { Minimize2 } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import useCommon from '@/app/CommonSlice'
import { IconButton } from '@/components/IconButton'
import { EpisodeDetailTabs } from './EpisodeDetailTabs'
import { PlayerProgressBar } from './PlayerProgressBar'
import { PlayerTimeControls } from './PlayerTimeControls'
import { PlayerVolumeSlider } from './PlayerVolumeSlider'
import { useCurrentEpisode } from './queue'
import { usePlayingPodcast } from './usePlayingPodcast'

/** The full-screen player: the episode with its details, and the controls. */
export const DetailedAudioPlayer = () => {
    const { t } = useTranslation()
    const setDetailedAudioPlayerOpen = useCommon((state) => state.setDetailedAudioPlayerOpen)
    const episode = useCurrentEpisode()?.podcastEpisode
    const podcast = usePlayingPodcast()

    return createPortal(
        // biome-ignore lint/a11y/noNoninteractiveElementInteractions lint/a11y/useKeyWithClickEvents: only stops clicks inside the player from reaching the page behind it
        <div
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={t('player')}
            className="grid grid-rows-[1fr_auto] fixed inset-0 bg-background md:h-full overflow-x-hidden overflow-y-auto z-30"
            onClick={(event) => event.stopPropagation()}
        >
            <IconButton
                label={t('minimize-player')}
                className="absolute top-2 left-2 cursor-pointer text-foreground hover:text-muted-foreground"
                onClick={() => setDetailedAudioPlayerOpen(false)}
            >
                <Minimize2 size={28} aria-hidden="true" />
            </IconButton>

            <div className="grid grid-cols-[1fr] grid-rows-[auto_1fr] md:grid-cols-[auto_1fr] md:grid-rows-1 md:items-start gap-4 xs:gap-8 md:gap-10 px-4 py-8 xs:px-8 md:px-12 overflow-hidden">
                <div className="flex flex-col xs:flex-row items-center gap-4 md:block h-full place-content-center">
                    <div
                        className="aspect-square bg-center bg-cover md:mb-4 rounded-xl h-40 md:h-60 lg:h-80"
                        style={{ backgroundImage: `url("${episode?.local_image_url}")` }}
                    />
                    <div className="text-center xs:text-left">
                        <span className="block font-bold leading-tight mb-2 text-xl lg:text-2xl text-foreground">
                            {episode?.name}
                        </span>
                        <span className="block lg:text-lg text-foreground">{podcast?.name}</span>
                    </div>
                </div>

                {episode && <EpisodeDetailTabs key={episode.episode_id} episode={episode} />}
            </div>

            <div className="bg-background px-2 xs:p-4">
                <PlayerProgressBar className="mb-2" />
                <div className="grid grid-col-1 xs:grid-cols-[0_1fr_12rem] md:grid-cols-[12rem_1fr_12rem] justify-items-center px-3 xs:px-4 md:px-10">
                    <div />
                    <PlayerTimeControls />
                    <PlayerVolumeSlider />
                </div>
            </div>
        </div>,
        document.body,
    )
}
