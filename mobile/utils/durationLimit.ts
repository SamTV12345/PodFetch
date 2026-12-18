import type { components } from '@/schema'

type PodcastSetting = components['schemas']['PodcastSetting']
type Setting = components['schemas']['Setting']

/** A duration limit is stored in seconds, and entered in whole minutes. */

/** The minutes a limit of `seconds` is shown as; '' for no limit. */
export const secondsToMinutes = (seconds: number | null | undefined): string =>
    seconds ? String(Math.max(1, Math.round(seconds / 60))) : ''

/** The limit in seconds that the entered text stands for; null for none. */
export const minutesToSeconds = (entered: string): number | null => {
    const minutes = Math.round(Number(entered))
    return entered.trim() !== '' && minutes > 0 ? minutes * 60 : null
}

/** Whether a minimum longer than the maximum was entered: nothing would be shown. */
export const limitsContradict = (min: number | null, max: number | null): boolean => !!min && !!max && min > max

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
    minDurationSeconds: null,
    maxDurationSeconds: null,
})
