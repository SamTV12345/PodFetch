import type { components } from '@/schema'
import type { DownloadedEpisode } from '@/store/offlineStore'

type EpisodeDto = components['schemas']['PodcastEpisodeDto']
type HistoryDto = components['schemas']['EpisodeDto']

const VIDEO_EXTENSIONS = new Set(['mp4', 'm4v', 'mov', 'webm'])

/** File extension of a URL or path, ignoring the query; '' when there is none. */
export const fileExtension = (url: string): string => {
    const extension = url.split('?')[0]?.split('.').pop()?.toLowerCase() ?? ''
    return /^[a-z0-9]{2,8}$/.test(extension) ? extension : ''
}

export const isVideoUrl = (url: string): boolean => VIDEO_EXTENSIONS.has(fileExtension(url))

/** The day an episode was published; '' when the feed gives no readable date. */
export const publishedDay = (date: string, language?: string): string =>
    date ? new Date(date).toLocaleDateString(language) : ''

/** A downloaded episode as the player expects it, playing the local file. */
export const toPlayableEpisode = (download: DownloadedEpisode): EpisodeDto => ({
    id: download.episodeId,
    episode_id: download.episodeId,
    podcast_id: download.podcastId,
    guid: download.episodeId,
    name: download.name,
    url: download.localPath,
    local_url: download.localPath,
    image_url: download.imageUrl || download.podcastImageUrl,
    local_image_url: download.imageUrl,
    total_time: download.totalTime,
    description: '',
    date_of_recording: download.downloadedAt,
    deleted: false,
    episode_numbering_processed: true,
    status: true,
})

/**
 * Where to resume: the furthest of the device's and the server's position, so
 * offline listening is not lost to an older server state. Undefined when the
 * episode was never played.
 */
export const resumeHistory = (
    download: DownloadedEpisode,
    positionSeconds: number,
    serverHistory: HistoryDto | undefined,
): HistoryDto | undefined => {
    if (serverHistory) return { ...serverHistory, position: positionSeconds }
    if (positionSeconds <= 0) return undefined
    return {
        podcast: '',
        episode: download.localPath,
        timestamp: new Date().toISOString(),
        guid: download.episodeId,
        action: 'play',
        started: 0,
        position: positionSeconds,
        total: download.totalTime,
        device: 'mobile',
    }
}
