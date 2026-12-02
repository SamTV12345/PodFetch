import { useQueryClient } from '@tanstack/react-query'
import { Trans, useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { SafeHtml } from '@/components/SafeHtml'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { updateEpisode, withPosition } from '@/features/episodes/api'
import useAudioPlayer from './AudioPlayerSlice'
import { useQueuedEpisode } from './queue'
import { usePlayback } from './usePlayback'
import { usePlaybackLogger } from './usePlaybackLogger'

/** Asks before an episode that was listened to the end plays again from the start. */
export const ReplayDialog = () => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()
    const logPosition = usePlaybackLogger()
    const { playQueued } = usePlayback()
    const request = useAudioPlayer((state) => state.replayRequest)
    const setReplayRequest = useAudioPlayer((state) => state.setReplayRequest)
    const episodeId = request?.queue[request.index]
    const episode = useQueuedEpisode(episodeId)?.podcastEpisode
    const close = () => setReplayRequest(undefined)

    const restart = async () => {
        if (!request || !episodeId) {
            return
        }
        updateEpisode(queryClient, episodeId, (queued) => withPosition(queued, 0))
        logPosition(episodeId, 0)
        await playQueued(request.queue, request.index, 'start')
    }

    return (
        <Dialog open={request !== undefined} onOpenChange={(open) => !open && close()}>
            <DialogContent className="max-w-2xl">
                <DialogTitle className="sr-only">{t('restart-playing')}</DialogTitle>
                <div className="text-foreground mb-5">
                    <Trans
                        t={t}
                        i18nKey="you-already-listened"
                        components={{ name: <SafeHtml as="span" html={episode?.name} /> }}
                    />
                </div>
                <div className="flex gap-3 float-right">
                    <CustomButtonSecondary onClick={close}>{t('cancel')}</CustomButtonSecondary>
                    <CustomButtonPrimary onClick={() => void restart()}>{t('restart-playing')}</CustomButtonPrimary>
                </div>
            </DialogContent>
        </Dialog>
    )
}
