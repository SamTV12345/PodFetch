import type { components } from '@/schema'
import { getAuthenticatedMediaUrl } from './mediaUrl'

type CastDevice = components['schemas']['CastDeviceResponse']
type Episode = components['schemas']['PodcastEpisodeDto']

// Same table as the web (ui/src/features/player/cast.ts), so both cast the same way.
const MIME_BY_EXTENSION: Record<string, string> = {
    m4a: 'audio/mp4',
    mp4: 'audio/mp4',
    aac: 'audio/mp4',
    ogg: 'audio/ogg',
    opus: 'audio/ogg',
    webm: 'audio/webm',
    wav: 'audio/wav',
    flac: 'audio/flac',
}

/** The MIME type a cast device needs, from the file extension; MP3 unless known otherwise. */
export const guessMimeFromUrl = (url: string | undefined | null): string => {
    const extension = url?.split('?')[0]?.split('.').pop()?.toLowerCase() ?? ''
    return MIME_BY_EXTENSION[extension] ?? 'audio/mpeg'
}

/** Translation key of the kind of cast device. */
export const deviceKindKey = (device: Pick<CastDevice, 'kind'>) => {
    if (device.kind.startsWith('mopidy')) return 'cast-kind-mopidy'
    return device.kind === 'chromecast_shared' ? 'cast-kind-shared' : 'cast-kind-personal'
}

/** An agent counts as online while its last heartbeat is less than a minute old. */
export const isAgentOnline = (agentId?: string | null, lastSeenAt?: string | null, now = Date.now()): boolean => {
    if (!agentId || !lastSeenAt) return false
    const seen = Date.parse(lastSeenAt)
    if (Number.isNaN(seen)) return false
    return now - seen < 60_000
}

/**
 * The request that starts casting an episode. The cast device fetches the media
 * itself, so a server copy gets the API key (basic auth only) in its URL.
 */
export const castSessionRequest = (
    episode: Episode,
    device: Pick<CastDevice, 'chromecast_uuid'>,
    serverUrl: string,
    apiKey: string | null,
) => {
    const url = episode.local_url ? getAuthenticatedMediaUrl(episode.local_url, serverUrl, apiKey) : episode.url
    return {
        chromecast_uuid: device.chromecast_uuid,
        episode_id: episode.episode_id,
        url,
        mime: guessMimeFromUrl(url),
        title: episode.name,
        artwork_url: episode.image_url || null,
        duration_secs: episode.total_time || null,
    }
}
