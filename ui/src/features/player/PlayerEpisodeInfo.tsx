import { Maximize2 } from 'lucide-react'
import type { FC } from 'react'
import { useTranslation } from 'react-i18next'
import useCommon from '@/app/CommonSlice'
import type { components } from '../../../schema'

type PlayerEpisodeInfoProps = {
    podcastEpisode?: components['schemas']['PodcastEpisodeDto']
    podcast?: components['schemas']['PodcastDto'] | undefined
}

export const PlayerEpisodeInfo: FC<PlayerEpisodeInfoProps> = ({ podcastEpisode, podcast }) => {
    const setDetailedAudioPlayerOpen = useCommon((state) => state.setDetailedAudioPlayerOpen)
    const { t } = useTranslation()

    return (
        <div className="flex items-center gap-3">
            {/* Thumbnail */}
            <div
                className="hidden md:block relative aspect-square bg-center bg-cover h-full rounded-md"
                style={{ backgroundImage: `url("${podcastEpisode?.local_image_url}")` }}
            >
                <button
                    type="button"
                    aria-label={t('open-player')}
                    title={t('open-player')}
                    className="absolute inset-0 grid place-items-center bg-[rgba(0,0,0,0.5)] cursor-pointer opacity-0 hover:opacity-100 focus-visible:opacity-100 rounded-md transition-opacity"
                    onClick={() => {
                        setDetailedAudioPlayerOpen(true)
                    }}
                >
                    <Maximize2 size={20} className="text-background" aria-hidden="true" />
                </button>
            </div>

            {/* Titles */}
            <div className="text-center xs:text-left">
                <span className="line-clamp-3 md:line-clamp-2 font-bold leading-tight text-sm text-foreground">
                    {podcastEpisode?.name}
                </span>
                <span className="hidden md:inline text-xs text-foreground">{podcast?.name}</span>
            </div>
        </div>
    )
}
