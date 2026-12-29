import { router } from 'expo-router'

/** From the player to the page of a podcast. The player closes first, so Back doesn't open it again. */
export const openPodcastFromPlayer = (podcastId: string) => {
    router.back()
    router.push({ pathname: '/podcasts/[id]/details', params: { id: podcastId } })
}
