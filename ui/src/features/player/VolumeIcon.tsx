import { Volume, Volume1, Volume2, VolumeX } from 'lucide-react'
import { type FC, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { IconButton } from '@/components/IconButton'
import { useMediaElement } from './PlayerProvider'

interface VolumeProps {
    max: number
    volume: number
}

const ICON_SIZE = 22

/** Mute toggle whose icon shows the current volume. */
export const VolumeIcon: FC<VolumeProps> = ({ max, volume }) => {
    const { t } = useTranslation()
    const media = useMediaElement()
    const [muted, setMuted] = useState(false)

    const toggleMuted = () => {
        media.muted = !muted
        setMuted(!muted)
    }

    const Icon = muted ? VolumeX : volume === 0 ? Volume : volume / max < 0.5 ? Volume1 : Volume2

    return (
        <IconButton
            label={t(muted ? 'unmute' : 'mute')}
            aria-pressed={muted}
            className="text-foreground hover:text-muted-foreground"
            onClick={toggleMuted}
        >
            <Icon size={ICON_SIZE} aria-hidden="true" />
        </IconButton>
    )
}
