import { createContext, type ReactNode, use, useLayoutEffect, useRef, useState } from 'react'
import { createMediaElement } from './media'

const MediaElementContext = createContext<HTMLVideoElement | null>(null)

/** The media element of the PlayerProvider around the calling component. */
export const useMediaElement = () => {
    const media = use(MediaElementContext)
    if (!media) {
        throw new Error('useMediaElement needs a <PlayerProvider> around it')
    }
    return media
}

/**
 * Shows the media element here while mounted (e.g. a video in the detailed
 * player) and gives it back to where it was when unmounted.
 */
export const MediaSlot = ({ className }: { className?: string }) => {
    const media = useMediaElement()
    const slotRef = useRef<HTMLDivElement>(null)

    useLayoutEffect(() => {
        const slot = slotRef.current
        if (!slot) {
            return
        }
        const previousParent = media.parentElement
        const previousClassName = media.className
        slot.appendChild(media)
        media.className = className ?? ''
        return () => {
            if (previousParent && media.parentElement === slot) {
                previousParent.appendChild(media)
                media.className = previousClassName
            }
        }
    }, [media, className])

    return <div ref={slotRef} className="contents" />
}

const createParking = (media: HTMLMediaElement) => {
    const parking = document.createElement('div')
    parking.hidden = true
    media.className = 'hidden'
    parking.appendChild(media)
    return parking
}

/** Owns the media element the whole app plays through. */
export const PlayerProvider = ({ children }: { children: ReactNode }) => {
    const [media] = useState(createMediaElement)
    // Where the element waits while no MediaSlot shows it. Created with the
    // element, so a slot that mounts first still knows where to give it back.
    const [parking] = useState(() => createParking(media))
    const hostRef = useRef<HTMLDivElement>(null)

    useLayoutEffect(() => {
        hostRef.current?.appendChild(parking)
    }, [parking])

    return (
        <MediaElementContext value={media}>
            <div ref={hostRef} className="contents" />
            {children}
        </MediaElementContext>
    )
}
