import { Maximize, PictureInPicture2 } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { IconButton } from '@/components/IconButton'
import type { components } from '../../../schema'
import { isVideoUrl } from './media'
import { MediaSlot, useMediaElement } from './PlayerProvider'

/** Whether the media element holds a picture right now (a video track with a size). */
const useHasPicture = () => {
    const media = useMediaElement() as HTMLVideoElement
    const [hasPicture, setHasPicture] = useState(() => media.videoWidth > 0)
    useEffect(() => {
        const update = () => setHasPicture(media.videoWidth > 0)
        const events = ['loadedmetadata', 'resize', 'emptied'] as const
        for (const event of events) media.addEventListener(event, update)
        return () => {
            for (const event of events) media.removeEventListener(event, update)
        }
    }, [media])
    return hasPicture
}

/**
 * Whether the episode is a video: as the server knows it from the feed,
 * by its file name, or because the loaded file turns out to have a picture.
 */
export const useIsVideo = (episode: components['schemas']['PodcastEpisodeDto'] | undefined) => {
    const hasPicture = useHasPicture()
    if (!episode) return false
    return Boolean(episode.is_video) || isVideoUrl(episode.local_url || episode.url) || hasPicture
}

/** The playing video, with picture-in-picture and fullscreen. */
export const VideoView = () => {
    const { t } = useTranslation()
    const media = useMediaElement() as HTMLVideoElement
    const frameRef = useRef<HTMLDivElement>(null)
    const pictureInPicture = typeof document !== 'undefined' && document.pictureInPictureEnabled

    const button =
        'grid h-9 w-9 place-items-center rounded-full bg-black/55 text-white backdrop-blur transition-colors hover:bg-black/75'

    return (
        <div
            ref={frameRef}
            className="group relative mx-auto aspect-video w-full overflow-hidden rounded-[1.25rem] bg-black"
        >
            <MediaSlot className="h-full w-full bg-black object-contain" />
            <div className="absolute right-3 top-3 flex gap-2 opacity-100 transition-opacity sm:opacity-0 sm:group-hover:opacity-100 sm:group-focus-within:opacity-100">
                {pictureInPicture && (
                    <IconButton
                        label={t('picture-in-picture')}
                        className={button}
                        onClick={() => void media.requestPictureInPicture?.().catch(() => {})}
                    >
                        <PictureInPicture2 size={16} aria-hidden="true" />
                    </IconButton>
                )}
                <IconButton
                    label={t('fullscreen')}
                    className={button}
                    onClick={() => void frameRef.current?.requestFullscreen?.().catch(() => {})}
                >
                    <Maximize size={16} aria-hidden="true" />
                </IconButton>
            </div>
        </div>
    )
}
