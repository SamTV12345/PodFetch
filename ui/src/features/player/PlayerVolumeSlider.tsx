import { Slider } from '@/components/ui/slider'
import useAudioPlayer from './AudioPlayerSlice'
import { MAX_VOLUME } from './usePlayerShortcuts'
import { VolumeIcon } from './VolumeIcon'

/** The volume in percent. The media engine applies it to the element (see useMediaElementSync). */
export const PlayerVolumeSlider = () => {
    const volume = useAudioPlayer((state) => state.volume)
    const setVolume = useAudioPlayer((state) => state.setVolume)

    return (
        <div className="flex items-center gap-2 w-40 sm:w-full sm:px-0">
            <VolumeIcon max={MAX_VOLUME} volume={volume} />
            <Slider
                className="cursor-pointer w-full"
                value={[volume]}
                max={MAX_VOLUME}
                onValueChange={(value) => setVolume(Number(value))}
            />
            {/* Fixed width, so nothing shifts when the volume changes. */}
            <span className="inline-block text-xs text-foreground w-16">{volume}%</span>
        </div>
    )
}
