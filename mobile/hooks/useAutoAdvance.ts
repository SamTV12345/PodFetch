import type { AudioStatus } from 'expo-audio'
import { useEffect } from 'react'
import { useStore } from '@/store/store'

/** Plays the next episode of the queue when one ends. */
export const useAutoAdvance = (status: AudioStatus) => {
    const playNext = useStore((state) => state.playNext)
    useEffect(() => {
        if (status.didJustFinish) playNext()
    }, [status, playNext])
}
