import { Suspense } from 'react'
import { Outlet } from 'react-router-dom'
import { Loading } from '@/components/Loading'
import { useCurrentUser } from '@/features/auth/useCurrentUser'
import { EpisodeSearchModal } from '@/features/episodes/EpisodeSearchModal'
import { AudioComponents } from '@/features/player/AudioComponents'
import { PlayerProvider } from '@/features/player/PlayerProvider'
import { Header } from './layout/Header'
import { MainContentPanel } from './layout/MainContentPanel'
import { MobileNav } from './layout/MobileNav'
import { SectionLinks } from './layout/QuickLinks'
import { Sidebar } from './layout/Sidebar'
import { useServerEvents } from './socket'

export const Root = () => {
    const user = useCurrentUser()

    useServerEvents(user.data ? (user.data.apiKey ?? '') : undefined)

    return (
        <PlayerProvider>
            <div className="grid h-dvh grid-cols-[1fr] md:grid-cols-[15.5rem_1fr] grid-rows-[1fr_auto]">
                <Sidebar />
                <MainContentPanel>
                    <Header />
                    <div className="grid w-full max-w-[70rem] grid-cols-[minmax(0,1fr)] grid-rows-[1fr_auto] px-4 py-8 xs:px-8">
                        <div className="min-w-0">
                            {/* Phones: the other pages of this section, one tap away. */}
                            <SectionLinks />
                            {/* For pages that suspend while their data loads (useSuspenseQuery). */}
                            <Suspense fallback={<Loading />}>
                                <Outlet />
                            </Suspense>
                        </div>
                    </div>
                </MainContentPanel>
                <MobileNav />
                <AudioComponents />
                <EpisodeSearchModal />
            </div>
        </PlayerProvider>
    )
}
