import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { $api } from '@/lib/http'
import { enqueueSnackbar } from '@/lib/toast'
import {
    type EpisodeWithHistory,
    patchEpisode,
    updateEpisode,
    waitForDownload,
    withPlayedHistory,
    withPosition,
} from '../api'

/** What can be done with an episode from a list: download it, mark it as (un)played, favor it. */
export const useEpisodeActions = ({ podcastEpisode: episode, podcastHistoryItem }: EpisodeWithHistory) => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()
    const download = $api.useMutation('put', '/api/v1/podcasts/{id}/episodes/download')
    const favor = $api.useMutation('put', '/api/v1/podcasts/{id}/episodes/favor')
    const setPlayed = $api.useMutation('put', '/api/v1/podcasts/episode/{id}/played')

    return {
        /** Queues the download on the server and reports when the file is there. */
        downloadToServer: async () => {
            await download.mutateAsync({ params: { path: { id: episode.episode_id } } })
            enqueueSnackbar(t('episode-download-started'), { variant: 'info' })
            if (await waitForDownload(queryClient, episode.podcast_id, episode.episode_id)) {
                enqueueSnackbar(t('episode-downloaded-to-server'), { variant: 'success' })
            }
        },
        /**
         * Marks the episode as played, or as unplayed again (#2439). Shown at
         * once and undone if the server refuses; no listening time is counted.
         */
        setPlayed: async (played: boolean) => {
            const totalTime = episode.total_time || 0
            updateEpisode(queryClient, episode.episode_id, (cached) =>
                played ? withPlayedHistory(cached, totalTime) : withPosition(cached, 0),
            )
            try {
                await setPlayed.mutateAsync({
                    params: { path: { id: episode.episode_id } },
                    body: { played },
                })
            } catch (error) {
                updateEpisode(queryClient, episode.episode_id, (cached) => ({ ...cached, podcastHistoryItem }))
                enqueueSnackbar(t('mark-played-failed'), { variant: 'error' })
                throw error
            }
        },
        toggleFavorite: async () => {
            const favored = !episode.favored
            await favor.mutateAsync({ params: { path: { id: episode.id } }, body: { favored } })
            updateEpisode(queryClient, episode.episode_id, patchEpisode({ favored }))
        },
    }
}
