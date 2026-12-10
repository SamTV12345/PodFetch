import { ChevronDown } from 'lucide-react'
import { createPortal } from 'react-dom'
import { useTranslation } from 'react-i18next'
import useCommon from '@/app/CommonSlice'
import { Artwork } from '@/components/Artwork'
import { IconButton } from '@/components/IconButton'
import useAudioPlayer from './AudioPlayerSlice'
import { CastButton } from './CastButton'
import { chapterAt, usePlayingChapters } from './chapters'
import { EpisodeDetailTabs } from './EpisodeDetailTabs'
import { PlayerProgressBar } from './PlayerProgressBar'
import { PlayerTimeControls, SpeedButton } from './PlayerTimeControls'
import { PlayerVolumeSlider } from './PlayerVolumeSlider'
import { useCurrentEpisode } from './queue'
import { SleepTimerButton } from './SleepTimerButton'
import { usePlayingPodcast } from './usePlayingPodcast'
import { useIsVideo, VideoView } from './VideoView'

/** The full-screen player: cover and controls on the left, the episode's details on the right. */
export const DetailedAudioPlayer = () => {
    const { t } = useTranslation()
    const setDetailedAudioPlayerOpen = useCommon((state) => state.setDetailedAudioPlayerOpen)
    const episode = useCurrentEpisode()?.podcastEpisode
    const podcast = usePlayingPodcast()
    const currentTime = useAudioPlayer((state) => state.metadata?.currentTime ?? 0)
    const chapter = chapterAt(usePlayingChapters(), currentTime)
    const isVideo = useIsVideo(episode)

    return createPortal(
        // biome-ignore lint/a11y/noNoninteractiveElementInteractions lint/a11y/useKeyWithClickEvents: only stops clicks inside the player from reaching the page behind it
        <div
            tabIndex={-1}
            role="dialog"
            aria-modal="true"
            aria-label={t('player')}
            className="fixed inset-0 z-50 flex flex-col overflow-y-auto bg-background"
            onClick={(event) => event.stopPropagation()}
        >
            <header className="flex items-center gap-3 px-4 py-4 sm:px-7">
                <IconButton
                    label={t('minimize-player')}
                    className="grid h-10 w-10 place-items-center rounded-lg bg-card text-foreground transition-colors hover:bg-accent"
                    onClick={() => setDetailedAudioPlayerOpen(false)}
                >
                    <ChevronDown size={18} aria-hidden="true" />
                </IconButton>
                <span className="min-w-0 flex-1 truncate text-[0.8125rem] text-muted-foreground">
                    {podcast && t('playing-from', { name: podcast.name })}
                </span>
                <CastButton />
            </header>

            <div
                className={`grid flex-1 grid-cols-1 gap-10 px-4 pb-10 sm:px-14 md:gap-14 ${isVideo ? 'md:grid-cols-[minmax(0,44rem)_1fr]' : 'md:grid-cols-[minmax(0,28.75rem)_1fr]'}`}
            >
                <div className="flex flex-col gap-5 md:sticky md:top-0 md:self-start">
                    {/* A video episode shows its picture where the cover would be. */}
                    {isVideo ? (
                        <VideoView />
                    ) : (
                        <Artwork
                            sources={[episode?.local_image_url, podcast?.image_url]}
                            className="mx-auto aspect-square w-full max-w-115 rounded-[1.25rem] bg-muted object-cover"
                        />
                    )}
                    <div>
                        <h2 className="font-heading text-2xl font-semibold leading-tight text-foreground sm:text-[1.625rem]">
                            {episode?.name}
                        </h2>
                        <p className="mt-1.5 text-[0.9375rem] text-muted-foreground">
                            {[podcast?.name, chapter?.title].filter(Boolean).join(' · ')}
                        </p>
                    </div>
                    <PlayerProgressBar layout="stacked" />
                    {/* Phones: the time controls get their own row, speed and sleep timer go below. */}
                    <div className="grid grid-cols-2 items-center gap-x-2 gap-y-4 sm:flex sm:justify-between">
                        <SpeedButton className="h-9 justify-self-start" />
                        <div className="order-first col-span-2 flex justify-center sm:order-none">
                            <PlayerTimeControls size="large" />
                        </div>
                        <SleepTimerButton className="h-9 justify-self-end" />
                    </div>
                    <PlayerVolumeSlider className="w-full" />
                </div>

                {episode && <EpisodeDetailTabs key={episode.episode_id} episode={episode} />}
            </div>
        </div>,
        document.body,
    )
}
