import { describe, expect, it } from 'vitest'
import { clampPosition, formatPlaybackTime, knownDuration, nextSpeed, pointerPercentage } from './playerTime'

describe('player time helpers', () => {
    it('formats positions, with hours only when needed', () => {
        expect(formatPlaybackTime(undefined)).toBe('00:00')
        expect(formatPlaybackTime(65.4)).toBe('01:05')
        expect(formatPlaybackTime(3600 + 4 * 60 + 5)).toBe('01:04:05')
        expect(formatPlaybackTime(-3)).toBe('00:00')
    })

    it('cycles through the speeds and starts over after the fastest', () => {
        expect(nextSpeed(1)).toBe(1.1)
        expect(nextSpeed(3)).toBe(0.5)
        expect(nextSpeed(1.7)).toBe(0.5)
    })

    it('falls back to the feed duration while the media element does not know it', () => {
        expect(knownDuration(Number.NaN, 600)).toBe(600)
        expect(knownDuration(Number.POSITIVE_INFINITY, 600)).toBe(600)
        expect(knownDuration(0, 600)).toBe(600)
        expect(knownDuration(512, 600)).toBe(512)
    })

    it('keeps seek targets inside the episode', () => {
        expect(clampPosition(-5, 100)).toBe(0)
        expect(clampPosition(130, 100)).toBe(100)
        expect(clampPosition(130, 0)).toBe(130)
    })

    it('turns a pointer position into a percentage of the bar', () => {
        expect(pointerPercentage(150, { left: 100, width: 200 })).toBe(25)
        expect(pointerPercentage(50, { left: 100, width: 200 })).toBe(0)
        expect(pointerPercentage(400, { left: 100, width: 200 })).toBe(100)
        expect(pointerPercentage(400, { left: 100, width: 0 })).toBe(0)
    })
})
