import { downloadQualityOf, fallbackSettings } from './podcastSettings'

describe('the download quality', () => {
    it('is what the server stores, and audio for anything it does not know', () => {
        expect(downloadQualityOf('video-1080')).toBe('video-1080')
        expect(downloadQualityOf('video-8k')).toBe('audio')
        expect(downloadQualityOf(undefined)).toBe('audio')
    })
})

describe('the settings of a podcast without its own', () => {
    it('take over the instance-wide ones, stay inactive and download audio only', () => {
        const settings = fallbackSettings('p1', { autoDownload: false, podcastPrefill: 5 } as never)

        expect(settings).toMatchObject({
            podcastId: 'p1',
            activated: false,
            autoDownload: false,
            podcastPrefill: 5,
            downloadQuality: 'audio',
            minDurationSeconds: null,
            maxDurationSeconds: null,
        })
    })

    it('use the built-in defaults while the instance settings are unknown', () => {
        expect(fallbackSettings('p1')).toMatchObject({ autoDownload: true, autoUpdate: true, nfoFormat: 'off' })
    })
})
