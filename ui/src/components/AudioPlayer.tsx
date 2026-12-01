import {Activity, type FC} from 'react'
import type { AudioAmplifier } from '../models/AudioAmplifier'
import { DrawerAudioPlayer } from './DrawerAudioPlayer'
import { HiddenAudioPlayer } from './HiddenAudioPlayer'
import useAudioPlayer from "../store/AudioPlayerSlice";

type AudioPlayerProps = {
    audioAmplifier: AudioAmplifier | undefined
    setAudioAmplifier: (audioAmplifier: AudioAmplifier | undefined) => void
}

export const AudioPlayer: FC<AudioPlayerProps> = ({  audioAmplifier, setAudioAmplifier }) => {
    const loadedPodcastEpisode = useAudioPlayer(state => state.loadedPodcastEpisode)

    return <>
        <div id="media-player-parking-slot" className="hidden">
            {/* biome-ignore lint/a11y/useMediaCaption: hidden media engine for the player UI; transcripts are shown in the player's transcript tab */}
            <video
                id="audio-player"
                crossOrigin="anonymous"
                playsInline
                controls={false}
                className="hidden"
            />
        </div>
        <HiddenAudioPlayer setAudioAmplifier={setAudioAmplifier} />
        <Activity mode={loadedPodcastEpisode ? "visible" : "hidden"}>
            <DrawerAudioPlayer audioAmplifier={audioAmplifier} />
        </Activity>
    </>
}
