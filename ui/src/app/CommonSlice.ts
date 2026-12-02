import { create } from 'zustand'

/** UI state shared across the layout. */
type CommonState = {
    sidebarCollapsed: boolean
    detailedAudioPlayerOpen: boolean
    setSidebarCollapsed: (sidebarCollapsed: boolean) => void
    setDetailedAudioPlayerOpen: (detailedAudioPlayerOpen: boolean) => void
}

const useCommon = create<CommonState>((set) => ({
    sidebarCollapsed: true,
    detailedAudioPlayerOpen: false,
    setSidebarCollapsed: (sidebarCollapsed) => set({ sidebarCollapsed }),
    setDetailedAudioPlayerOpen: (detailedAudioPlayerOpen) => set({ detailedAudioPlayerOpen }),
}))

export default useCommon
