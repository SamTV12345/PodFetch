import type { AudioPlayer, AudioStatus } from 'expo-audio'
import { useEffect } from 'react'
import { create } from 'zustand'
import { useStore } from '@/store/store'

/** Minutes the sleep timer offers. */
export const SLEEP_MINUTES = [5, 15, 30, 45, 60, 90] as const

/** Later than this, nothing played when the timer ran out, so there was nothing to pause. */
const MISSED_MS = 10_000

type SleepTimerState = {
    /** When playback pauses (epoch ms); null while no timer runs. */
    endsAt: number | null
    start: (minutes: number) => void
    cancel: () => void
}

export const useSleepTimer = create<SleepTimerState>()((set) => ({
    endsAt: null,
    start: (minutes) => set({ endsAt: Date.now() + minutes * 60_000 }),
    cancel: () => set({ endsAt: null }),
}))

/** Whole minutes until the timer runs out, at least 1 while it runs. */
export const minutesUntil = (endsAt: number, now: number) => Math.max(1, Math.ceil((endsAt - now) / 60_000))

/**
 * Pauses the player once the sleep timer runs out. Checked with every status
 * the player reports instead of a timer: Android runs no JS timers while the
 * app is in the background, which is where people fall asleep.
 */
export const useSleepTimerPause = (player: AudioPlayer, status: AudioStatus) => {
    useEffect(() => {
        const { endsAt, cancel } = useSleepTimer.getState()
        if (endsAt === null || !status.playing) return
        const late = Date.now() - endsAt
        if (late < 0) return
        cancel()
        if (late > MISSED_MS) return
        player.pause()
        useStore.getState().setIsPlaying(false)
    }, [player, status])
}
