/**
 * Query keys for data that lives on the device (SQLite, downloaded files,
 * network state). Everything under `offline` can be invalidated at once
 * after a change on the device.
 */
export const offlineKeys = {
    all: ['offline'] as const,
    downloads: () => [...offlineKeys.all, 'downloads'] as const,
    downloadList: () => [...offlineKeys.downloads(), 'list'] as const,
    podcastDownloads: (podcastId: string) => [...offlineKeys.downloads(), 'podcast', podcastId] as const,
    download: (episodeId: string) => [...offlineKeys.downloads(), 'episode', episodeId] as const,
    progress: (episodeId: string) => [...offlineKeys.all, 'progress', episodeId] as const,
    pendingSync: () => [...offlineKeys.all, 'pending-sync'] as const,
    online: () => [...offlineKeys.all, 'online'] as const,
}
