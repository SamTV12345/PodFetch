import { Slider } from '@/components/ui/slider'
import { cn } from '@/lib/utils'
import useAudioPlayer from './AudioPlayerSlice'
import { MAX_VOLUME } from './usePlayerShortcuts'
import { VolumeIcon } from './VolumeIcon'

/** The volume in percent. The media engine applies it to the element (see useMediaElementSync). */
export const PlayerVolumeSlider = ({ className }: { className?: string }) => {
    const volume = useAudioPlayer((state) => state.volume)
    const setVolume = useAudioPlayer((state) => state.setVolume)

    return (
        <div className={cn('flex items-center gap-2', className)}>
            <VolumeIcon max={MAX_VOLUME} volume={volume} />
            <Slider
                className="cursor-pointer w-full"
                value={[volume]}
                max={MAX_VOLUME}
                onValueChange={(value) => setVolume(Number(value))}
            />
            {/* Fixed width, so nothing shifts when the volume changes. */}
            <span className="inline-block w-10 text-xs tabular-nums text-muted-foreground">{volume}%</span>
        </div>
    )
}
