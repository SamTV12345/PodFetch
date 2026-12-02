import { create } from 'zustand'

/** UI state shared across the layout. */
type CommonState = {
    sidebarCollapsed: boolean
    detailedAudioPlayerOpen: boolean
    /** The episode search dialog, opened from the top bar or with a shortcut. */
    searchOpen: boolean
    setSearchOpen: (searchOpen: boolean) => void
    setSidebarCollapsed: (sidebarCollapsed: boolean) => void
    setDetailedAudioPlayerOpen: (detailedAudioPlayerOpen: boolean) => void
}

const useCommon = create<CommonState>((set) => ({
    sidebarCollapsed: true,
    detailedAudioPlayerOpen: false,
    searchOpen: false,
    setSearchOpen: (searchOpen) => set({ searchOpen }),
    setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
    setDetailedAudioPlayerOpen: (detailedAudioPlayerOpen) => set({ detailedAudioPlayerOpen }),
}))

export default useCommon
