import { Volume, Volume1, Volume2, VolumeX } from 'lucide-react'
import { type FC, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { IconButton } from '../components/IconButton'
import { getAudioPlayer } from '../utils/audioPlayer'

interface VolumeProps {
    max: number
    volume: number
}

const ICON_SIZE = 22

/** Mute toggle whose icon shows the current volume. */
export const VolumeIcon: FC<VolumeProps> = ({ max, volume }) => {
    const { t } = useTranslation()
    const [muted, setMuted] = useState(false)

    const toggleMuted = () => {
        const audioPlayer = getAudioPlayer()
        if (!audioPlayer) return
        audioPlayer.muted = !muted
        setMuted(!muted)
    }

    const Icon = muted ? VolumeX : volume === 0 ? Volume : volume / max < 0.5 ? Volume1 : Volume2

    return (
        <IconButton
            label={t(muted ? 'unmute' : 'mute')}
            aria-pressed={muted}
            className="ui-text hover:ui-text-hover"
            onClick={toggleMuted}
        >
            <Icon size={ICON_SIZE} aria-hidden="true" />
        </IconButton>
    )
}
