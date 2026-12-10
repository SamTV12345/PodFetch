import { Maximize2, Pause, Play } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import useCommon from '@/app/CommonSlice'
import { Artwork } from '@/components/Artwork'
import { CastButton } from './CastButton'
import { PlayerProgressBar } from './PlayerProgressBar'
import { PlayerTimeControls, SpeedButton } from './PlayerTimeControls'
import { PlayerVolumeSlider } from './PlayerVolumeSlider'
import { useCurrentEpisode } from './queue'
import { SleepTimerButton } from './SleepTimerButton'
import { usePlayerControls } from './usePlayerControls'
import { usePlayingPodcast } from './usePlayingPodcast'

/** Cover and titles; the cover opens the full player. */
const NowPlayingInfo = () => {
    const { t } = useTranslation()
    const setDetailedAudioPlayerOpen = useCommon((state) => state.setDetailedAudioPlayerOpen)
    const episode = useCurrentEpisode()?.podcastEpisode
    const podcast = usePlayingPodcast()

    return (
        <div className="flex min-w-0 flex-1 items-center gap-3">
            <button
                type="button"
                aria-label={t('open-player')}
                title={t('open-player')}
                onClick={() => setDetailedAudioPlayerOpen(true)}
                className="group relative h-11 w-11 flex-none overflow-hidden rounded-md bg-muted focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
            >
                {episode && (
                    <Artwork
                        sources={[episode.local_image_url, podcast?.image_url]}
                        className="h-full w-full object-cover"
                    />
                )}
                <span className="absolute inset-0 grid place-items-center bg-black/50 opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
                    <Maximize2 size={16} className="text-white" aria-hidden="true" />
                </span>
            </button>
            <div className="min-w-0">
                <div className="truncate text-sm font-semibold text-foreground">{episode?.name}</div>
                <div className="truncate text-xs text-muted-foreground">{podcast?.name}</div>
            </div>
        </div>
    )
}

/** Below md: a compact card above the tab bar. Tapping it opens the full player. */
const MiniPlayer = () => {
    const { t } = useTranslation()
    const setDetailedAudioPlayerOpen = useCommon((state) => state.setDetailedAudioPlayerOpen)
    const episode = useCurrentEpisode()?.podcastEpisode
    const podcast = usePlayingPodcast()
    const controls = usePlayerControls()

    return (
        <div className="fixed inset-x-2 bottom-[4.5rem] z-40 flex items-center gap-2.5 rounded-xl bg-foreground p-2 pr-3 text-background shadow-overlay md:hidden">
            <button
                type="button"
                onClick={() => setDetailedAudioPlayerOpen(true)}
                aria-label={t('open-player')}
                className="flex min-w-0 flex-1 items-center gap-2.5 text-left"
            >
                {episode && (
                    <Artwork
                        sources={[episode.local_image_url, podcast?.image_url]}
                        className="h-10 w-10 flex-none rounded-md object-cover"
                    />
                )}
                <span className="flex min-w-0 flex-1 flex-col gap-1.5">
                    <span className="truncate text-[0.8125rem] font-semibold">{episode?.name}</span>
                    <span className="block h-0.5 rounded-full bg-background/25">
                        <span
                            className="block h-0.5 rounded-full bg-primary"
                            style={{ width: `${controls.position?.percentage ?? 0}%` }}
                        />
                    </span>
                </span>
            </button>
            <button
                type="button"
                aria-label={t(controls.isPlaying ? 'pause' : 'play')}
                onClick={controls.togglePlay}
                className="grid h-9 w-9 flex-none place-items-center"
            >
                {controls.isPlaying ? (
                    <Pause size={18} fill="currentColor" aria-hidden="true" />
                ) : (
                    <Play size={18} fill="currentColor" aria-hidden="true" />
                )}
            </button>
        </div>
    )
}

/** The player bar along the bottom while an episode is loaded. */
export const DrawerAudioPlayer = () => {
    const { t } = useTranslation()
    const setDetailedAudioPlayerOpen = useCommon((state) => state.setDetailedAudioPlayerOpen)

    return (
        <>
            <MiniPlayer />
            <section
                data-testid="audio-player-bar"
                aria-label={t('player')}
                className="fixed bottom-0 left-0 right-0 z-40 hidden items-center gap-5 border-t border-border bg-card px-6 py-3 md:left-62 md:flex"
            >
                <NowPlayingInfo />
                <div className="flex min-w-70 flex-[2] flex-col items-center gap-1.5">
                    <PlayerTimeControls />
                    <PlayerProgressBar className="w-full max-w-140" />
                </div>
                <div className="flex flex-1 items-center justify-end gap-1.5">
                    <SpeedButton />
                    <SleepTimerButton className="hidden lg:flex" />
                    <CastButton />
                    <PlayerVolumeSlider className="hidden w-36 xl:flex" />
                    <button
                        type="button"
                        aria-label={t('open-player')}
                        title={t('open-player')}
                        onClick={() => setDetailedAudioPlayerOpen(true)}
                        className="grid h-8 w-8 place-items-center rounded-md border border-border bg-card text-foreground transition-colors hover:bg-accent"
                    >
                        <Maximize2 size={14} aria-hidden="true" />
                    </button>
                </div>
            </section>
        </>
    )
}
