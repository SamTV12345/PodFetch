import { CirclePlay } from 'lucide-react'
import { type FC, useMemo } from 'react'
import useAudioPlayer from '@/features/player/AudioPlayerSlice'
import { startAudioPlayer } from '@/features/player/audioPlayer'
import type { components } from '../../../schema'

type EpisodeCardProps = {
    podcast: components['schemas']['PodcastDto']
    podcastEpisode: components['schemas']['PodcastEpisodeDto']
    podcastHistory?: components['schemas']['EpisodeDto'] | null
}

export const EpisodeCard: FC<EpisodeCardProps> = ({ podcast, podcastEpisode, podcastHistory }) => {
    const setCurrentEpisodeIndex = useAudioPlayer((state) => state.setCurrentPodcastEpisode)
    const setCurrentEpisodes = useAudioPlayer((state) => state.setQueue)
    const playPercentage = useMemo(() => {
        return podcastHistory?.total ? ((podcastHistory.position ?? 0) * 100) / podcastHistory.total : 0
    }, [podcastHistory])

    return (
        <button
            type="button"
            className="group block w-full cursor-pointer text-left rounded-xl focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-(--ring)"
            key={`${podcastEpisode.episode_id}dv`}
            onClick={async (e) => {
                // Prevent icon click from triggering info modal
                e.stopPropagation()
                setCurrentEpisodes([
                    {
                        podcastEpisode,
                        podcastHistoryItem: podcastHistory,
                    },
                ])
                setCurrentEpisodeIndex(0)
                if (playPercentage < 98 && podcastEpisode.total_time > 0) {
                    await startAudioPlayer(podcastEpisode.local_url, podcastHistory?.position ?? 0)
                }
            }}
        >
            {/* Thumbnail */}
            <div
                className="relative aspect-square bg-center bg-cover mb-2 overflow-hidden rounded-xl transition-shadow group-hover:shadow-[0_4px_32px_rgba(0,0,0,0.3)] w-full"
                key={podcastEpisode.episode_id}
                style={{ backgroundImage: `url("${podcastEpisode.local_image_url}")` }}
            >
                <div className="absolute inset-0 grid place-items-center bg-[rgba(0,0,0,0.5)] opacity-0 group-hover:opacity-100 transition-opacity">
                    {/* Lucide's CirclePlay is stroke-only by default; passing
                        fill='currentColor' filled BOTH the circle and the play
                        triangle white, so the icon collapsed to a featureless
                        white blob on the dark scrim. Without `fill` we get the
                        outlined play-in-circle shape, with `strokeWidth=1.5`
                        for slightly bolder lines at this 72px size. */}
                    <CirclePlay
                        size={72}
                        strokeWidth={1.5}
                        className="text-white group-active:scale-90"
                        key={`${podcastEpisode.episode_id}icon`}
                    />
                </div>

                {
                    /* Progress bar */
                    podcastHistory?.total && podcastHistory.position && (
                        <div className="absolute bottom-0 inset-x-0 ui-bg-foreground">
                            <div className="bg-primary h-1.5" style={{ width: `${playPercentage}%` }}></div>
                        </div>
                    )
                }
            </div>

            {/* Titles */}
            <div>
                <span className="block font-bold leading-[1.2] mb-2 text-sm ui-text transition-colors group-hover:ui-text-hover break-normal">
                    {podcastEpisode.name}
                </span>
                <span className="block leading-[1.2] text-xs ui-text">{podcast.name}</span>
            </div>
        </button>
    )
}
