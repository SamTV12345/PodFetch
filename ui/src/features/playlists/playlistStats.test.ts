import type { TFunction } from 'i18next'
import { describe, expect, it } from 'vitest'
import { anEpisode } from '../../../test/fixtures'
import { formatDuration, remainingSeconds, shuffled, totalSeconds } from './playlistStats'

const episode = (total_time: number, position?: number) => ({
    ...anEpisode({ total_time }),
    podcastHistoryItem: position === undefined ? null : ({ position, total: total_time } as never),
})

const t = ((key: string, options: Record<string, unknown>) =>
    key === 'minutes-short'
        ? `${options.count} min`
        : `${options.hours} h ${options.minutes} min`) as unknown as TFunction

describe('playlist stats', () => {
    it('adds up the length and what is left to hear', () => {
        const items = [episode(600), episode(1200, 600)]
        expect(totalSeconds(items)).toBe(1800)
        expect(remainingSeconds(items)).toBe(1200)
    })

    it('writes durations in minutes, or hours and minutes', () => {
        expect(formatDuration(t, 12 * 60)).toBe('12 min')
        expect(formatDuration(t, 125 * 60)).toBe('2 h 05 min')
    })

    it('shuffles a copy and keeps every item', () => {
        const items = [1, 2, 3, 4]
        const result = shuffled(items, () => 0)
        expect(result).toEqual([2, 3, 4, 1])
        expect(items).toEqual([1, 2, 3, 4])
    })
})
