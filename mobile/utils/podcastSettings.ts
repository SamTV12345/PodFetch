import type { components } from '@/schema'

type PodcastSetting = components['schemas']['PodcastSetting']
type Setting = components['schemas']['Setting']

/** What of a YouTube video a podcast downloads, with the translation keys. The values are the ones the server stores. */
export const DOWNLOAD_QUALITIES = [
    { value: 'audio', label: 'download-quality-audio' },
    { value: 'video-720', label: 'download-quality-video-720' },
    { value: 'video-1080', label: 'download-quality-video-1080' },
    { value: 'video-2160', label: 'download-quality-video-2160' },
] as const

export type DownloadQuality = (typeof DOWNLOAD_QUALITIES)[number]['value']

/** The quality a stored value stands for; anything unknown is audio, as on the server. */
export const downloadQualityOf = (value: string | undefined): DownloadQuality =>
    DOWNLOAD_QUALITIES.find((quality) => quality.value === value)?.value ?? 'audio'

/**
 * The settings of a podcast that has none of its own yet: the instance-wide
 * ones the server falls back to. Saving them creates the podcast's own, which
 * stay inactive (`activated: false`) exactly as in the web app.
 */
export const fallbackSettings = (podcastId: string, instance?: Setting): PodcastSetting => ({
    activated: false,
    podcastId,
    autoCleanup: instance?.autoCleanup ?? false,
    autoCleanupDays: instance?.autoCleanupDays ?? 0,
    autoDownload: instance?.autoDownload ?? true,
    autoUpdate: instance?.autoUpdate ?? true,
    directPaths: instance?.directPaths ?? false,
    episodeFormat: instance?.episodeFormat ?? '',
    episodeNumbering: instance?.episodeNumbering ?? false,
    podcastFormat: instance?.podcastFormat ?? '',
    podcastPrefill: instance?.podcastPrefill ?? 0,
    replaceInvalidCharacters: instance?.replaceInvalidCharacters ?? false,
    replacementStrategy: instance?.replacementStrategy ?? 'replace-with-dash-and-underscore',
    useExistingFilename: instance?.useExistingFilename ?? false,
    useOneCoverForAllEpisodes: instance?.useOneCoverForAllEpisodes ?? false,
    nfoFormat: instance?.nfoFormat ?? 'off',
    coverFilename: instance?.coverFilename ?? 'image',
    downloadQuality: 'audio',
    minDurationSeconds: null,
    maxDurationSeconds: null,
})
