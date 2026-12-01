import { Play } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useParams } from 'react-router-dom'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { Heading2 } from '@/components/Heading2'
import useAudioPlayer from '@/features/player/AudioPlayerSlice'
import { startAudioPlayer } from '@/features/player/audioPlayer'
import { PodcastEpisodeAlreadyPlayed } from '@/features/player/PodcastEpisodeAlreadyPlayed'
import { PodcastDetailItem } from '@/features/podcasts/PodcastDetailItem'
import { PodcastInfoModal } from '@/features/podcasts/PodcastInfoModal'
import { $api } from '@/lib/http'
import type { components } from '../../../schema'

export const PlaylistDetailPage = () => {
    const { t } = useTranslation()
    const params = useParams()
    const setSelectedEpisodes = useAudioPlayer((state) => state.setQueue)
    const [infoModalOpen, setInfoModalOpen] = useState(false)
    const [infoModalEpisode, setInfoModalEpisode] = useState<components['schemas']['PodcastEpisodeDto'] | undefined>(
        undefined,
    )
    const setSelectedEpisodeIndex = useAudioPlayer((state) => state.setCurrentPodcastEpisode)
    const playlistQuery = $api.useQuery(
        'get',
        '/api/v1/playlist/{playlist_id}',
        {
            params: {
                path: {
                    playlist_id: String(params.id),
                },
            },
        },
        { enabled: !!params.id },
    )

    const selectedPlaylist = playlistQuery.data

    const playFromIndex = async (index: number) => {
        const items = selectedPlaylist?.items ?? []
        const startItem = items[index]
        if (!startItem) {
            return
        }
        setSelectedEpisodes(items)
        setSelectedEpisodeIndex(index)
        await startAudioPlayer(startItem.podcastEpisode.local_url, startItem.podcastHistoryItem?.position ?? 0)
    }

    if (!selectedPlaylist) {
        return null
    }

    return (
        <div>
            <PodcastInfoModal open={infoModalOpen} onOpenChange={setInfoModalOpen} episode={infoModalEpisode} />
            <PodcastEpisodeAlreadyPlayed />

            <div className="mb-6 rounded-xl border ui-border p-4">
                <Heading2 className="mb-2">{selectedPlaylist.name}</Heading2>
                <div className="text-sm ui-text-muted">{t('item_other', { count: selectedPlaylist.items.length })}</div>
                <div className="mt-4 flex flex-wrap items-center gap-2">
                    <CustomButtonPrimary
                        onClick={() => {
                            void playFromIndex(0)
                        }}
                        disabled={selectedPlaylist.items.length === 0}
                    >
                        <Play size={16} fill="currentColor" className="mr-1" />
                        {t('play-all')}
                    </CustomButtonPrimary>
                    <CustomButtonSecondary
                        onClick={() => {
                            void playFromIndex(0)
                        }}
                        disabled={selectedPlaylist.items.length === 0}
                    >
                        {t('restart')}
                    </CustomButtonSecondary>
                </div>
            </div>

            <Heading2 className="mb-8">{t('available-episodes')}</Heading2>
            {selectedPlaylist.items.map((episode, index) => {
                return (
                    <div key={episode.podcastEpisode.id} className="relative">
                        <PodcastDetailItem
                            episode={episode}
                            index={index}
                            currentEpisodes={selectedPlaylist.items}
                            onShowInfo={(ep) => {
                                setInfoModalEpisode(ep)
                                setInfoModalOpen(true)
                            }}
                        />
                        <button
                            type="button"
                            className="absolute right-0 top-0 text-xs ui-text-accent hover:ui-text-accent-hover"
                            onClick={() => {
                                void playFromIndex(index)
                            }}
                        >
                            {t('play-from-here')}
                        </button>
                    </div>
                )
            })}
        </div>
    )
}
