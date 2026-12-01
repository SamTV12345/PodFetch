import type { FC } from 'react'
import { Slider } from '@/components/ui/slider'
import { useKeyDown } from '../hooks/useKeyDown'
import { VolumeIcon } from '../icons/VolumeIcon'
import type { AudioAmplifier } from '../models/AudioAmplifier'
import useAudioPlayer from '../store/AudioPlayerSlice'
import { getAudioPlayer } from '../utils/audioPlayer'
import { VOLUME_STEP } from '../utils/Utilities'

type PlayerVolumeSliderProps = {
    audioAmplifier: AudioAmplifier | undefined
}

export const PlayerVolumeSlider: FC<PlayerVolumeSliderProps> = ({ audioAmplifier }) => {
    const volume = useAudioPlayer((state) => state.volume)
    const setVolume = useAudioPlayer((state) => state.setVolume)

    useKeyDown(
        () => {
            const newVolume = Math.max(0, volume - VOLUME_STEP)
            setVolume(newVolume)
            const audioPlayer = getAudioPlayer()
            if (audioPlayer) {
                audioPlayer.volume = Math.min(1, newVolume / 100)
            }
            if (audioAmplifier) {
                audioAmplifier.setVolume(newVolume / 100)
            }
        },
        ['ArrowDown'],
        false,
    )

    useKeyDown(
        () => {
            const newVolume = Math.min(300, volume + VOLUME_STEP)
            setVolume(newVolume)
            const audioPlayer = getAudioPlayer()
            if (audioPlayer) {
                audioPlayer.volume = Math.min(1, newVolume / 100)
            }
            if (audioAmplifier) {
                audioAmplifier.setVolume(newVolume / 100)
            }
        },
        ['ArrowUp'],
        false,
    )

    const applyVolumeToPlayer = (newVolume: number) => {
        const audioPlayer = getAudioPlayer()
        if (audioPlayer) {
            audioPlayer.volume = Math.min(1, newVolume / 100)
        }
        if (audioAmplifier) {
            audioAmplifier.setVolume(newVolume / 100)
        }
    }

    return (
        <div className="flex items-center gap-2 w-40 sm:w-full sm:px-0">
            <VolumeIcon max={300} volume={volume} />

            {/*  Volume max 300 as some podcast providers have inconsistent sound profiles */}
            <Slider
                className="cursor-pointer w-full"
                value={[volume]}
                max={300}
                onValueChange={(v) => {
                    const newVolume = Number(v)
                    setVolume(newVolume)
                    applyVolumeToPlayer(newVolume)
                }}
            />

            {/* Fixed width to avoid layout shift when volume changes */}
            <span className="inline-block text-xs ui-text w-16">{volume}%</span>
        </div>
    )
}
