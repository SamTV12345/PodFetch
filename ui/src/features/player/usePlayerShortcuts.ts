import { useKeyDown } from '@/hooks/useKeyDown'
import useAudioPlayer from './AudioPlayerSlice'
import { SKIPPED_TIME, VOLUME_STEP } from './constants'
import type { PlayerControls } from './usePlayerControls'

export const MAX_VOLUME = 300

/** Keyboard shortcuts of the player, registered once for the whole app. */
export const usePlayerShortcuts = (controls: PlayerControls) => {
    const changeVolume = (delta: number) => {
        const { volume, setVolume } = useAudioPlayer.getState()
        setVolume(Math.min(MAX_VOLUME, Math.max(0, volume + delta)))
    }

    useKeyDown(['k', ' '], controls.togglePlay)
    useKeyDown(['j', 'ArrowLeft'], () => controls.seekBy(-SKIPPED_TIME))
    useKeyDown(['l', 'ArrowRight'], () => controls.seekBy(SKIPPED_TIME))
    useKeyDown(['ArrowDown'], () => changeVolume(-VOLUME_STEP))
    useKeyDown(['ArrowUp'], () => changeVolume(VOLUME_STEP))
}
