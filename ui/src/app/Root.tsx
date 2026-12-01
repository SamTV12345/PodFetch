import { useEffect } from 'react'
import { Outlet } from 'react-router-dom'
import App from '@/App'
import { EpisodeSearchModal } from '@/features/episodes/EpisodeSearchModal'
import { AudioComponents } from '@/features/player/AudioComponents'
import { $api } from '@/lib/http'
import { Header } from './layout/Header'
import { MainContentPanel } from './layout/MainContentPanel'
import { Sidebar } from './layout/Sidebar'
import { connectSocket } from './socket'

export const Root = () => {
    const user = $api.useQuery('get', '/api/v1/users/{username}', {
        params: { path: { username: 'me' } },
    })

    useEffect(() => {
        if (user.data) {
            connectSocket(user.data.apiKey || '')
        }
    }, [user.data])

    return (
        <App>
            <div className="grid grid-cols-[1fr] md:grid-cols-[18rem_1fr] grid-rows-[1fr_auto]">
                <Sidebar />
                <MainContentPanel>
                    <Header />
                    <div className="grid grid-rows-[1fr_auto] pb-8">
                        <Outlet />
                    </div>
                </MainContentPanel>
                <AudioComponents />
                <EpisodeSearchModal />
            </div>
        </App>
    )
}
