import { Activity } from 'react'
import useCommon from '@/app/CommonSlice'
import { DetailedAudioPlayer } from './DetailedAudioPlayer'
import { DrawerAudioPlayer } from './DrawerAudioPlayer'
import { MediaEngine } from './MediaEngine'
import { useCurrentEpisodeId } from './queue'
import { ReplayDialog } from './ReplayDialog'

/** Everything of the player that is on screen next to the pages. */
export const AudioComponents = () => {
    const detailedPlayerOpen = useCommon((state) => state.detailedAudioPlayerOpen)
    const hasEpisode = useCurrentEpisodeId() !== undefined

    return (
        <>
            <MediaEngine />
            <ReplayDialog />
            <Activity mode={hasEpisode ? 'visible' : 'hidden'}>
                <DrawerAudioPlayer />
            </Activity>
            <Activity mode={detailedPlayerOpen ? 'visible' : 'hidden'}>
                <DetailedAudioPlayer />
            </Activity>
        </>
    )
}
