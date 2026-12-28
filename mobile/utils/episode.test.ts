import type { DownloadedEpisode } from '@/store/offlineStore'
import { fileExtension, isVideoUrl, publishedDay, resumeHistory, toPlayableEpisode } from './episode'

const download: DownloadedEpisode = {
    episodeId: 'ep-1',
    podcastId: 'pod-1',
    name: 'Folge',
    localPath: 'file:///documents/episodes/ep-1.mp3',
    originalUrl: 'https://cdn.example/ep-1.mp3',
    imageUrl: '',
    totalTime: 1800,
    downloadedAt: '2026-01-01T00:00:00Z',
    fileSize: 10,
    podcastName: 'Podcast',
    podcastImageUrl: 'https://cdn.example/podcast.jpg',
}

it('publishedDay is empty for an episode without a date', () => {
    expect(publishedDay('2026-11-14T12:00:00+00:00', 'en-US')).toBe('11/14/2026')
    expect(publishedDay('', 'en-US')).toBe('')
})

it.each([
    ['https://x/a.MP4?t=1', 'mp4'],
    ['file:///a/b.m4a', 'm4a'],
    ['https://x/stream', ''],
    ['https://x/a.toolongextension', ''],
])('fileExtension(%p) is %p', (url, extension) => {
    expect(fileExtension(url)).toBe(extension)
})

it('recognises video files', () => {
    expect(isVideoUrl('file:///a.mov')).toBe(true)
    expect(isVideoUrl('file:///a.mp3')).toBe(false)
})

it('plays the local file and falls back to the podcast cover', () => {
    expect(toPlayableEpisode(download)).toMatchObject({
        episode_id: 'ep-1',
        url: download.localPath,
        local_url: download.localPath,
        image_url: 'https://cdn.example/podcast.jpg',
        total_time: 1800,
    })
})

describe('resumeHistory', () => {
    it('is undefined for an episode never played', () => {
        expect(resumeHistory(download, 0, undefined)).toBeUndefined()
    })

    it('resumes at the device position without server history', () => {
        expect(resumeHistory(download, 120, undefined)).toMatchObject({ position: 120, total: 1800, device: 'mobile' })
    })

    it('keeps the server history but with the given position', () => {
        const server = {
            podcast: 'feed',
            episode: 'url',
            timestamp: 't',
            guid: 'g',
            action: 'play',
            position: 10,
            total: 1800,
            device: 'web',
        }

        expect(resumeHistory(download, 600, server as never)).toEqual({ ...server, position: 600 })
    })
})
