import { act, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { minutesUntil, useSleepTimer, useSleepTimerPause } from './sleepTimer'

describe('sleep timer', () => {
    beforeEach(() => vi.useFakeTimers())
    afterEach(() => {
        useSleepTimer.getState().cancel()
        vi.useRealTimers()
    })

    it('rounds the time left up to whole minutes', () => {
        expect(minutesUntil(10 * 60_000, 0)).toBe(10)
        expect(minutesUntil(61_000, 0)).toBe(2)
        expect(minutesUntil(1_000, 0)).toBe(1)
    })

    it('pauses once the time is up and stops itself', () => {
        const pause = vi.fn()
        renderHook(() => useSleepTimerPause(pause))

        act(() => useSleepTimer.getState().start(1))
        act(() => vi.advanceTimersByTime(59_000))
        expect(pause).not.toHaveBeenCalled()

        act(() => vi.advanceTimersByTime(2_000))
        expect(pause).toHaveBeenCalledTimes(1)
        expect(useSleepTimer.getState().endsAt).toBeNull()
    })

    it('does nothing after it was cancelled', () => {
        const pause = vi.fn()
        renderHook(() => useSleepTimerPause(pause))

        act(() => useSleepTimer.getState().start(1))
        act(() => useSleepTimer.getState().cancel())
        act(() => vi.advanceTimersByTime(120_000))
        expect(pause).not.toHaveBeenCalled()
    })
})
