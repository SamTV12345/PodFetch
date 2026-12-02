import { Play } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { Heading2 } from '@/components/Heading2'
import type { EpisodeDto } from '@/features/episodes/api'
import { EpisodeRow } from '@/features/episodes/episode-row/EpisodeRow'
import { PodcastEpisodeAlreadyPlayed } from '@/features/player/PodcastEpisodeAlreadyPlayed'
import { playFromList } from '@/features/player/playback'
import { PodcastInfoModal } from '@/features/podcasts/PodcastInfoModal'
import { useRequiredParam } from '@/hooks/useRequiredParam'
import { $api } from '@/lib/http'

/** A playlist's episodes in order, playable as a whole or from any episode on. */
export const PlaylistDetailPage = () => {
    const { t } = useTranslation()
    const playlistId = useRequiredParam('id')
    const [infoEpisode, setInfoEpisode] = useState<EpisodeDto>()
    const playlist = $api.useQuery('get', '/api/v1/playlist/{playlist_id}', {
        params: { path: { playlist_id: playlistId } },
    }).data

    if (!playlist) {
        return null
    }

    const { items } = playlist

    return (
        <div>
            <PodcastInfoModal
                open={infoEpisode !== undefined}
                onOpenChange={(open) => !open && setInfoEpisode(undefined)}
                episode={infoEpisode}
            />
            <PodcastEpisodeAlreadyPlayed />

            <div className="mb-6 rounded-xl border ui-border p-4">
                <Heading2 className="mb-2">{playlist.name}</Heading2>
                <div className="text-sm ui-text-muted">{t('item_other', { count: items.length })}</div>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                    <CustomButtonPrimary onClick={() => playFromList(items, 0)} disabled={items.length === 0}>
                        <Play size={16} fill="currentColor" className="mr-1" aria-hidden="true" />
                        {t('play-all')}
                    </CustomButtonPrimary>
                    <CustomButtonSecondary
                        onClick={() => playFromList(items, 0, { fromStart: true })}
                        disabled={items.length === 0}
                    >
                        {t('restart')}
                    </CustomButtonSecondary>
                </div>
            </div>

            <Heading2 className="mb-8">{t('available-episodes')}</Heading2>
            {items.map((episode, index) => (
                // biome-ignore lint/suspicious/noArrayIndexKey: an episode can be in a playlist twice
                <div key={`${episode.podcastEpisode.id}-${index}`} className="relative">
                    <EpisodeRow episode={episode} list={items} index={index} onShowInfo={setInfoEpisode} />
                    <button
                        type="button"
                        className="absolute right-0 top-0 text-xs ui-text-accent hover:ui-text-accent-hover"
                        onClick={() => playFromList(items, index)}
                    >
                        {t('play-from-here')}
                    </button>
                </div>
            ))}
        </div>
    )
}
