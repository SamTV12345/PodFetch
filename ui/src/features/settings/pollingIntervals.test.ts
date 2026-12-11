import { describe, expect, it } from 'vitest'
import { joinInterval, splitInterval } from './pollingIntervals'

describe('intervals', () => {
    it('shows minutes in the largest unit they fill evenly', () => {
        expect(splitInterval(15)).toEqual({ amount: 15, unit: 'minutes' })
        expect(splitInterval(90)).toEqual({ amount: 90, unit: 'minutes' })
        expect(splitInterval(120)).toEqual({ amount: 2, unit: 'hours' })
        expect(splitInterval(3 * 1440)).toEqual({ amount: 3, unit: 'days' })
        expect(splitInterval(14 * 1440)).toEqual({ amount: 2, unit: 'weeks' })
        expect(splitInterval(30 * 1440)).toEqual({ amount: 1, unit: 'months' })
    })

    it('turns a number and a unit into whole minutes, at least one', () => {
        expect(joinInterval(2, 'weeks')).toBe(20160)
        expect(joinInterval(1, 'months')).toBe(43200)
        expect(joinInterval(0, 'hours')).toBe(60)
    })
})
