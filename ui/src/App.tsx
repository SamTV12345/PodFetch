import { type FC, type PropsWithChildren, Suspense } from 'react'
import { createBrowserRouter, createRoutesFromElements, Navigate, Route } from 'react-router-dom'
import { HomePageSelector } from '@/app/HomePageSelector'
import {
    DiscoverViewLazyLoad,
    EpisodeSearchViewLazyLoad,
    EpisodesArchiveViewLazyLoad,
    HomepageViewLazyLoad,
    InboxViewLazyLoad,
    PlaylistViewLazyLoad,
    PodcastDetailViewLazyLoad,
    PodcastInfoViewLazyLoad,
    PodcastViewLazyLoad,
    SettingsViewLazyLoad,
    StatisticsViewLazyLoad,
    TimeLineViewLazyLoad,
    UserAdminViewLazyLoad,
    WaitingListViewLazyLoad,
} from '@/app/lazyPages'
import { Root } from '@/app/Root'
import { UserAdminInvites } from '@/features/admin/invites/UserAdminInvites'
import { UserAdminUsers } from '@/features/admin/UserAdminUsers'
import { AcceptInvite } from '@/features/auth/AcceptInvite'
import { Login } from '@/features/auth/Login'
import { PlaylistPage } from '@/features/playlists/PlaylistPage'
import { GPodderIntegration } from '@/features/profile/GPodderIntegration'
import { MopidyIntegration } from '@/features/profile/MopidyIntegration'
import { UserManagementPage } from '@/features/profile/ProfilePage'
import { SettingsData } from '@/features/settings/SettingsData'
import { SettingsEvents } from '@/features/settings/SettingsEvents'
import { SettingsNaming } from '@/features/settings/SettingsNaming'
import { SettingsOPMLExport } from '@/features/settings/SettingsOPMLExport'
import { SettingsPodcastDelete } from '@/features/settings/SettingsPodcastDelete'
import { SettingsRescan } from '@/features/settings/SettingsRescan'
import { TagsPage } from '@/features/tags/TagsPage'

export const router = createBrowserRouter(
    createRoutesFromElements(
        <>
            <Route path="/" element={<Root />}>
                <Route index element={<Navigate to="home" />} />
                <Route path="home" element={<HomePageSelector />}>
                    <Route index element={<Navigate to="view" />} />
                    <Route
                        path="view"
                        element={
                            <Suspense>
                                <HomepageViewLazyLoad />
                            </Suspense>
                        }
                    />
                    <Route path={'playlist'}>
                        <Route
                            index
                            element={
                                <Suspense>
                                    <PlaylistPage />
                                </Suspense>
                            }
                        ></Route>
                        <Route
                            path={':id'}
                            element={
                                <Suspense>
                                    <PlaylistViewLazyLoad />
                                </Suspense>
                            }
                        />
                    </Route>
                </Route>
                <Route path={'podcasts'}>
                    <Route
                        index
                        element={
                            <Suspense>
                                <PodcastViewLazyLoad />
                            </Suspense>
                        }
                    />
                    <Route
                        path={':id/episodes'}
                        element={
                            <Suspense>
                                <PodcastDetailViewLazyLoad />
                            </Suspense>
                        }
                    />
                    <Route
                        path={':id/episodes/:podcastid'}
                        element={
                            <Suspense>
                                <PodcastDetailViewLazyLoad />
                            </Suspense>
                        }
                    />
                    <Route
                        path={'search'}
                        element={
                            <Suspense>
                                <EpisodeSearchViewLazyLoad />
                            </Suspense>
                        }
                    />
                </Route>

                <Route path="discover">
                    <Route
                        index
                        element={
                            <Suspense>
                                <DiscoverViewLazyLoad />
                            </Suspense>
                        }
                    />
                    <Route
                        path=":tab"
                        element={
                            <Suspense>
                                <DiscoverViewLazyLoad />
                            </Suspense>
                        }
                    />
                </Route>
                <Route
                    path="inbox"
                    element={
                        <Suspense>
                            <InboxViewLazyLoad />
                        </Suspense>
                    }
                />
                <Route
                    path="waiting-list"
                    element={
                        <Suspense>
                            <WaitingListViewLazyLoad />
                        </Suspense>
                    }
                />
                <Route
                    path="episodes"
                    element={
                        <Suspense>
                            <EpisodesArchiveViewLazyLoad />
                        </Suspense>
                    }
                />
                <Route
                    path="timeline"
                    element={
                        <Suspense>
                            <TimeLineViewLazyLoad />
                        </Suspense>
                    }
                />
                <Route
                    path="stats"
                    element={
                        <Suspense>
                            <StatisticsViewLazyLoad />
                        </Suspense>
                    }
                />
                <Route path={'favorites'}>
                    <Route element={<PodcastViewLazyLoad onlyFavorites={true} />} index />
                    <Route
                        path={':id/episodes'}
                        element={
                            <Suspense>
                                <PodcastDetailViewLazyLoad />
                            </Suspense>
                        }
                    />
                    <Route
                        path={':id/episodes/:podcastid'}
                        element={
                            <Suspense>
                                <PodcastDetailViewLazyLoad />
                            </Suspense>
                        }
                    />
                </Route>
                <Route
                    path={'info'}
                    element={
                        <Suspense>
                            <PodcastInfoViewLazyLoad />
                        </Suspense>
                    }
                />
                <Route
                    path={'settings'}
                    element={
                        <Suspense>
                            <SettingsViewLazyLoad />
                        </Suspense>
                    }
                >
                    <Route index element={<Navigate to="retention" />} />
                    <Route path="retention" element={<SettingsData />} />
                    <Route path="opml" element={<SettingsOPMLExport />} />
                    <Route path="naming" element={<SettingsNaming />} />
                    <Route path="podcasts" element={<SettingsPodcastDelete />} />
                    <Route path="rescan" element={<SettingsRescan />} />
                    <Route path="gpodder" element={<GPodderIntegration />} />
                    <Route path="mopidy" element={<MopidyIntegration />} />
                    <Route path="events" element={<SettingsEvents />} />
                </Route>
                <Route
                    path={'administration'}
                    element={
                        <Suspense>
                            <UserAdminViewLazyLoad />
                        </Suspense>
                    }
                >
                    <Route index element={<Navigate to="users" />} />
                    <Route path="users" element={<UserAdminUsers />} />
                    <Route path="invites" element={<UserAdminInvites />} />
                </Route>
                <Route path={'profile'}>
                    <Route index element={<UserManagementPage />} />
                </Route>
                <Route path="tags">
                    <Route index element={<TagsPage />} />
                </Route>
            </Route>
            <Route path="/login" element={<Login />} />
            <Route path="/invite/:id" element={<AcceptInvite />}></Route>
        </>,
    ),
    {
        basename: import.meta.env.BASE_URL,
    },
)

const App: FC<PropsWithChildren> = ({ children }) => {
    return <Suspense>{children}</Suspense>
}

export default App
