import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { usePlaybackLogger } from '@/features/player/usePlaybackLogger'
import { $api } from '@/lib/http'
import { enqueueSnackbar } from '@/lib/toast'
import { type EpisodeWithHistory, patchEpisode, updateEpisode, waitForDownload, withPlayedHistory } from '../api'

/** What can be done with an episode from a list: download it, mark it as played, favor it. */
export const useEpisodeActions = ({ podcastEpisode: episode }: EpisodeWithHistory) => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()
    const logPlaybackTime = usePlaybackLogger()
    const download = $api.useMutation('put', '/api/v1/podcasts/{id}/episodes/download')
    const favor = $api.useMutation('put', '/api/v1/podcasts/{id}/episodes/favor')

    return {
        /** Queues the download on the server and reports when the file is there. */
        downloadToServer: async () => {
            await download.mutateAsync({ params: { path: { id: episode.episode_id } } })
            enqueueSnackbar(t('episode-download-started'), { variant: 'info' })
            if (await waitForDownload(queryClient, episode.podcast_id, episode.episode_id)) {
                enqueueSnackbar(t('episode-downloaded-to-server'), { variant: 'success' })
            }
        },
        markAsPlayed: () => {
            const totalTime = episode.total_time || 0
            logPlaybackTime(episode.episode_id, totalTime)
            updateEpisode(queryClient, episode.episode_id, (cached) => withPlayedHistory(cached, totalTime))
        },
        toggleFavorite: async () => {
            const favored = !episode.favored
            await favor.mutateAsync({ params: { path: { id: episode.id } }, body: { favored } })
            updateEpisode(queryClient, episode.episode_id, patchEpisode({ favored }))
        },
    }
}
