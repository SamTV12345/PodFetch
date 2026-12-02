import { describe, expect, it } from 'vitest'
import { chapterAt, chapterMarks } from './chapters'

const chapter = (startTime: number, title = `at ${startTime}`) => ({
    id: title,
    startTime,
    endTime: startTime + 60,
    title,
})

describe('chapters on the progress bar', () => {
    it('marks where chapters start, leaving out the very start and end', () => {
        expect(chapterMarks([chapter(0), chapter(25), chapter(75), chapter(100)], 100)).toEqual([25, 75])
    })

    it('has no marks while the duration is unknown', () => {
        expect(chapterMarks([chapter(10)], 0)).toEqual([])
    })

    it('finds the chapter that covers a position', () => {
        const chapters = [chapter(0, 'Intro'), chapter(30, 'Main'), chapter(90, 'Outro')]
        expect(chapterAt(chapters, 45)?.title).toBe('Main')
        expect(chapterAt(chapters, 90)?.title).toBe('Outro')
        expect(chapterAt([], 10)).toBeUndefined()
    })
})
