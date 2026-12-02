import { useTranslation } from 'react-i18next'
import { $api } from '@/lib/http'
import { useSnackbar } from '@/lib/toast'
import useCast from './CastSlice'
import { type CastDevice, guessMimeFromUrl } from './cast'
import { useMediaElement } from './PlayerProvider'
import { useCurrentEpisode } from './queue'

/** Hands the current episode over to a cast device; local playback pauses. */
export const useStartCast = () => {
    const { t } = useTranslation()
    const { enqueueSnackbar } = useSnackbar()
    const media = useMediaElement()
    const episode = useCurrentEpisode()?.podcastEpisode
    const setActiveSession = useCast((state) => state.setActiveSession)
    const startSession = $api.useMutation('post', '/api/v1/cast/sessions')

    return async (device: CastDevice) => {
        if (!episode) {
            enqueueSnackbar(t('cast-no-episode-loaded'), { variant: 'warning' })
            return
        }
        const url = episode.url || episode.local_url
        if (!url) {
            enqueueSnackbar(t('cast-no-stream-url'), { variant: 'error' })
            return
        }
        media.pause()
        try {
            const session = await startSession.mutateAsync({
                body: {
                    chromecast_uuid: device.chromecast_uuid,
                    episode_id: episode.id,
                    url,
                    mime: guessMimeFromUrl(url),
                    title: episode.name,
                    artwork_url: episode.image_url || episode.local_image_url || undefined,
                    duration_secs: episode.total_time > 0 ? episode.total_time : undefined,
                },
            })
            setActiveSession({
                sessionId: session.session_id,
                chromecastUuid: session.chromecast_uuid,
                deviceName: device.name,
                episodeId: session.episode_id ?? episode.id,
                state: session.state,
                positionSecs: session.position_secs,
                volume: session.volume,
                durationSecs: episode.total_time,
            })
        } catch {
            // The API middleware already showed the error.
        }
    }
}
