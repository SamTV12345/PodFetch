import { create } from 'zustand'
import type { components } from '../../schema'

// Define a type for the slice state
interface CommonProps {
    sidebarCollapsed: boolean
    podcastAlreadyPlayed: boolean
    detailedAudioPlayerOpen: boolean
    detailedAudioPlayerTab: 'description' | 'chapters' | 'video' | 'transcript'
    currentDetailedPodcastId: string | undefined
    podcastEpisodeAlreadyPlayed: components['schemas']['PodcastEpisodeWithHistory'] | undefined
    setSidebarCollapsed: (sidebarCollapsed: boolean) => void
    setDetailedAudioPlayerOpen: (detailedAudioPlayerOpen: boolean) => void
    setDetailedAudioPlayerTab: (tab: 'description' | 'chapters' | 'video' | 'transcript') => void
    setCurrentDetailedPodcastId: (currentDetailedPodcastId: string) => void
    setPodcastAlreadyPlayed: (podcastAlreadyPlayed: boolean) => void
    setPodcastEpisodeAlreadyPlayed: (
        podcastEpisodeAlreadyPlayed: components['schemas']['PodcastEpisodeWithHistory'],
    ) => void
}

const useCommon = create<CommonProps>((set) => ({
    sidebarCollapsed: true,
    detailedAudioPlayerOpen: false,
    detailedAudioPlayerTab: 'description',
    currentDetailedPodcastId: undefined,
    podcastAlreadyPlayed: false,
    podcastEpisodeAlreadyPlayed: undefined,
    setSidebarCollapsed: (sidebarCollapsed: boolean) => set({ sidebarCollapsed }),
    setDetailedAudioPlayerOpen: (detailedAudioPlayerOpen: boolean) => set({ detailedAudioPlayerOpen }),
    setDetailedAudioPlayerTab: (tab) => set({ detailedAudioPlayerTab: tab }),
    setCurrentDetailedPodcastId: (currentDetailedPodcastId: string) => set({ currentDetailedPodcastId }),
    setPodcastAlreadyPlayed: (podcastAlreadyPlayed: boolean) => set({ podcastAlreadyPlayed }),
    setPodcastEpisodeAlreadyPlayed: (podcastEpisodeAlreadyPlayed) => set({ podcastEpisodeAlreadyPlayed }),
}))

export default useCommon
