import { Activity } from 'react'
import useAudioPlayer from './AudioPlayerSlice'
import { DrawerAudioPlayer } from './DrawerAudioPlayer'
import { MediaEngine } from './MediaEngine'

export const AudioPlayer = () => {
    const loadedPodcastEpisode = useAudioPlayer((state) => state.loadedPodcastEpisode)

    return (
        <>
            <MediaEngine />
            <Activity mode={loadedPodcastEpisode ? 'visible' : 'hidden'}>
                <DrawerAudioPlayer />
            </Activity>
        </>
    )
}
