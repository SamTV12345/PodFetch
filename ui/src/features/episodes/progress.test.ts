import { describe, expect, it } from 'vitest'
import { isInProgress, listenedFraction, minutesLeft } from './progress'

const history = (position: number, total: number) => ({ position, total }) as Parameters<typeof listenedFraction>[0]

describe('episode progress', () => {
    it('is the share listened, clamped to 0..1', () => {
        expect(listenedFraction(history(30, 120))).toBe(0.25)
        expect(listenedFraction(history(200, 120))).toBe(1)
        expect(listenedFraction(null)).toBe(0)
    })

    it('counts only started, unfinished episodes as in progress', () => {
        expect(isInProgress(history(0, 100))).toBe(false)
        expect(isInProgress(history(50, 100))).toBe(true)
        expect(isInProgress(history(99, 100))).toBe(false)
    })

    it('rounds the remaining time to whole minutes, at least one', () => {
        expect(minutesLeft(history(0, 1800))).toBe(30)
        expect(minutesLeft(history(1790, 1800))).toBe(1)
        expect(minutesLeft(history(1800, 1800))).toBe(0)
    })
})
