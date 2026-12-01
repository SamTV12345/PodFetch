import { useQueryClient } from '@tanstack/react-query'
import { Trans, useTranslation } from 'react-i18next'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { updateEpisode, withPosition } from '../api/episodes'
import { usePlaybackLogger } from '../hooks/usePlaybackLogger'
import useAudioPlayer from '../store/AudioPlayerSlice'
import useCommon from '../store/CommonSlice'
import { startAudioPlayer } from '../utils/audioPlayer'
import { CustomButtonPrimary } from './CustomButtonPrimary'
import { CustomButtonSecondary } from './CustomButtonSecondary'
import { SafeHtml } from './SafeHtml'

export const PodcastEpisodeAlreadyPlayed = () => {
    const infoModalOpen = useCommon((state) => state.podcastAlreadyPlayed)
    const selectedPodcastEpisode = useCommon((state) => state.podcastEpisodeAlreadyPlayed)
    const queue = useAudioPlayer((state) => state.queue)
    const queryClient = useQueryClient()
    const { t } = useTranslation()
    const logPlaybackTime = usePlaybackLogger()
    const setCurrentPodcastEpisode = useAudioPlayer((state) => state.setCurrentPodcastEpisode)
    const setPodcastAlreadyPlayed = useCommon((state) => state.setPodcastAlreadyPlayed)

    return (
        <Dialog
            open={infoModalOpen}
            onOpenChange={(open) => {
                if (!open) setPodcastAlreadyPlayed(false)
            }}
        >
            <DialogContent className="max-w-2xl">
                <DialogTitle className="sr-only">{t('restart-playing')}</DialogTitle>

                <div className="ui-text mb-5">
                    <Trans
                        t={t}
                        i18nKey={'you-already-listened'}
                        components={{
                            name: <SafeHtml as="span" html={selectedPodcastEpisode?.podcastEpisode.name} />,
                        }}
                    />
                </div>

                <div className="flex gap-3 float-right">
                    <CustomButtonSecondary onClick={() => setPodcastAlreadyPlayed(false)}>
                        {t('cancel')}
                    </CustomButtonSecondary>
                    <CustomButtonPrimary
                        onClick={async () => {
                            if (!selectedPodcastEpisode) {
                                return
                            }

                            const episodeId = selectedPodcastEpisode.podcastEpisode.episode_id
                            const index = queue.findIndex((e) => e.podcastEpisode.episode_id === episodeId)
                            updateEpisode(queryClient, episodeId, (e) => withPosition(e, 0))
                            if (index !== -1) {
                                setCurrentPodcastEpisode(index)
                            }
                            logPlaybackTime(selectedPodcastEpisode.podcastEpisode.episode_id, 0)
                            setPodcastAlreadyPlayed(false)
                            await startAudioPlayer(selectedPodcastEpisode.podcastEpisode.local_url, 0)
                        }}
                    >
                        {t('restart-playing')}
                    </CustomButtonPrimary>
                </div>
            </DialogContent>
        </Dialog>
    )
}
