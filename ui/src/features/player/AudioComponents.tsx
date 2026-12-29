import { Activity, lazy, Suspense } from 'react'
import useCommon from '@/app/CommonSlice'
import { DrawerAudioPlayer } from './DrawerAudioPlayer'
import { MediaEngine } from './MediaEngine'
import { useCurrentEpisodeId } from './queue'
import { ReplayDialog } from './ReplayDialog'

/**
 * Not part of the JavaScript the first page waits for. `Activity` renders it
 * hidden once the page is up, so it is usually there before it is opened.
 */
const DetailedAudioPlayer = lazy(() =>
    import('./DetailedAudioPlayer').then((module) => ({ default: module.DetailedAudioPlayer })),
)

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
                <Suspense>
                    <DetailedAudioPlayer />
                </Suspense>
            </Activity>
        </>
    )
}
