import { useQuery } from '@tanstack/react-query'
import { offlineKeys } from '@/hooks/offlineKeys'
import { downloadManager } from '@/store/downloadManager'
import { useStore } from '@/store/store'
import { log } from '@/utils/log'
import { remoteMediaUrl } from '@/utils/mediaUrl'

/**
 * What the playing episode plays from: its downloaded file, or else the
 * server. The audio player and the video picture share it.
 */
export const usePlaybackUrl = () => {
    const episode = useStore((state) => state.podcastEpisodeRecord?.podcastEpisode)
    const serverUrl = useStore((state) => state.serverUrl)
    const apiKey = useStore((state) => (state.authType === 'basic' ? state.userApiKey : null))

    // Keyed by episode: switching quickly can't let an older lookup win.
    const { data = '' } = useQuery({
        queryKey: [...offlineKeys.all, 'playback-url', episode?.episode_id, episode?.local_url, serverUrl, apiKey],
        queryFn: async () => {
            if (!episode) return ''
            const localPath = await downloadManager.getLocalPath(episode.episode_id)
            if (localPath) log.debug('Using local downloaded file:', localPath)
            return localPath ?? remoteMediaUrl(episode, serverUrl, apiKey)
        },
        enabled: Boolean(episode),
    })
    return data
}
