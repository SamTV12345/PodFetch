import {
    formatSegmentLength,
    isAd,
    type SkipPreferences,
    type SkipSegment,
    segmentAt,
    segmentRanges,
    skippableSegments,
} from './skipSegments'

const segment = (overrides: Partial<SkipSegment>): SkipSegment => ({
    uuid: `${overrides.source ?? 'sponsorblock'}-${overrides.startMs ?? 0}`,
    category: 'sponsor',
    actionType: 'skip',
    startMs: 0,
    endMs: 30_000,
    durationMismatch: false,
    votes: 0,
    locked: false,
    source: 'sponsorblock',
    ...overrides,
})

const preferences = (overrides: Partial<SkipPreferences> = {}): SkipPreferences => ({
    enabled: true,
    skipDetectedAds: true,
    skipSponsor: true,
    skipSelfpromo: false,
    skipInteraction: false,
    skipIntro: false,
    skipOutro: false,
    skipPreview: false,
    skipFiller: false,
    skipMusicOfftopic: false,
    ...overrides,
})

it('follows the category switches for SponsorBlock segments', () => {
    const sponsor = segment({ startMs: 50_000, endMs: 60_000 })
    const intro = segment({ category: 'intro', startMs: 0, endMs: 10_000 })
    expect(skippableSegments([sponsor, intro], preferences())).toEqual([sponsor])
    expect(skippableSegments([sponsor, intro], preferences({ skipIntro: true }))).toEqual([intro, sponsor])
})

it('skips detected ads unless switched off', () => {
    const ad = segment({ source: 'transcript', startMs: 600_000, endMs: 640_000 })
    expect(skippableSegments([ad], preferences({ skipSponsor: false }))).toEqual([ad])
    expect(skippableSegments([ad], preferences({ skipDetectedAds: false }))).toEqual([])
    expect(skippableSegments([ad], preferences({ enabled: false }))).toEqual([])
    expect(skippableSegments([ad], undefined)).toEqual([])
})

it('finds the segment a position is in, leaving out heard ones and the last half second', () => {
    const ad = segment({ startMs: 10_000, endMs: 20_000 })
    expect(segmentAt([ad], 15, new Set())).toBe(ad)
    expect(segmentAt([ad], 19.8, new Set())).toBeUndefined()
    expect(segmentAt([ad], 15, new Set([ad.uuid]))).toBeUndefined()
})

it('describes segments for the notice and the seek bar', () => {
    expect(formatSegmentLength(segment({ startMs: 0, endMs: 45_000 }))).toBe('45 s')
    expect(formatSegmentLength(segment({ startMs: 0, endMs: 90_000 }))).toBe('1:30')
    expect(isAd(segment({ source: 'chapters', category: 'sponsor' }))).toBe(true)
    expect(isAd(segment({ category: 'intro' }))).toBe(false)
    expect(segmentRanges([segment({ startMs: 25_000, endMs: 50_000 })], 100)).toEqual([
        { uuid: 'sponsorblock-25000', left: 25, width: 25 },
    ])
})
