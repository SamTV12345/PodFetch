import { fallbackSettings, limitsContradict, minutesToSeconds, secondsToMinutes } from './durationLimit'

describe('duration limits', () => {
    it('are entered in minutes and stored in seconds', () => {
        expect(minutesToSeconds('5')).toBe(300)
        expect(secondsToMinutes(300)).toBe('5')
    })

    it('mean no limit when empty, zero or not a positive number', () => {
        expect(minutesToSeconds('')).toBeNull()
        expect(minutesToSeconds('0')).toBeNull()
        expect(minutesToSeconds('-3')).toBeNull()
        expect(minutesToSeconds('abc')).toBeNull()
        expect(secondsToMinutes(null)).toBe('')
        expect(secondsToMinutes(undefined)).toBe('')
    })

    it('never show a short limit set through the API as no limit', () => {
        expect(secondsToMinutes(45)).toBe('1')
    })

    it('contradict each other only when the minimum is above the maximum', () => {
        expect(limitsContradict(600, 60)).toBe(true)
        expect(limitsContradict(60, 60)).toBe(false)
        expect(limitsContradict(600, null)).toBe(false)
        expect(limitsContradict(null, 60)).toBe(false)
    })
})

describe('the settings of a podcast without its own', () => {
    it('take over the instance-wide ones and stay inactive', () => {
        const settings = fallbackSettings('p1', { autoDownload: false, podcastPrefill: 5 } as never)

        expect(settings).toMatchObject({
            podcastId: 'p1',
            activated: false,
            autoDownload: false,
            podcastPrefill: 5,
            minDurationSeconds: null,
            maxDurationSeconds: null,
        })
    })

    it('use the built-in defaults while the instance settings are unknown', () => {
        expect(fallbackSettings('p1')).toMatchObject({ autoDownload: true, autoUpdate: true, nfoFormat: 'off' })
    })
})
