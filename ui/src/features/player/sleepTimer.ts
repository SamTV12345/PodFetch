import { useEffect, useEffectEvent } from 'react'
import { create } from 'zustand'

/** Minutes the sleep timer offers. */
export const SLEEP_MINUTES = [5, 15, 30, 45, 60, 90] as const

type SleepTimerState = {
    /** When playback pauses (epoch ms); null while no timer runs. */
    endsAt: number | null
    start: (minutes: number, now?: number) => void
    cancel: () => void
}

export const useSleepTimer = create<SleepTimerState>()((set) => ({
    endsAt: null,
    start: (minutes, now = Date.now()) => set({ endsAt: now + minutes * 60_000 }),
    cancel: () => set({ endsAt: null }),
}))

/** Whole minutes until the timer runs out, at least 1 while it runs. */
export const minutesUntil = (endsAt: number, now = Date.now()) => Math.max(1, Math.ceil((endsAt - now) / 60_000))

/** Pauses playback once the sleep timer runs out. Mounted once, with the media engine. */
export const useSleepTimerPause = (pause: () => void) => {
    const endsAt = useSleepTimer((state) => state.endsAt)
    const onTick = useEffectEvent(() => {
        const { endsAt: current, cancel } = useSleepTimer.getState()
        if (current !== null && Date.now() >= current) {
            cancel()
            pause()
        }
    })

    useEffect(() => {
        if (endsAt === null) return
        const timer = setInterval(onTick, 1000)
        return () => clearInterval(timer)
    }, [endsAt])
}
