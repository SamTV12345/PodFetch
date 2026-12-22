import { chapterIndexAt, segmentIndexAt } from './episodeContents'

it('finds the chapter that covers a time', () => {
    const chapters = [10, 60, 120].map((startTime) => ({ id: `${startTime}`, title: '', startTime, endTime: 0 }))

    expect([0, 10, 59.9, 60, 500].map((seconds) => chapterIndexAt(chapters, seconds))).toEqual([-1, 0, 0, 1, 2])
})

it('finds the segment being spoken, past those without a time', () => {
    const segments = [0, null, 2500].map((startMs, idx) => ({ idx, startMs, text: '' }))

    expect([0, 2.4, 2.5].map((seconds) => segmentIndexAt(segments, seconds))).toEqual([0, 0, 2])
    expect(segmentIndexAt([{ idx: 0, text: '' }], 5)).toBe(-1)
})
