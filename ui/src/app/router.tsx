import type { ComponentType } from 'react'
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom'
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
import { HomePageSelector } from './HomePageSelector'
import { Root } from './Root'
import { RouteError } from './RouteError'

/**
 * A route component in its own chunk. The router loads it before it
 * navigates, so pages need no Suspense of their own.
 */
const page =
    <Module,>(load: () => Promise<Module>, pick: (module: Module) => ComponentType) =>
    async () => ({ Component: pick(await load()) })

const podcastsPage = (onlyFavorites: boolean) =>
    page(
        () => import('@/features/podcasts/PodcastsPage'),
        ({ Podcasts }) =>
            () => <Podcasts onlyFavorites={onlyFavorites} />,
    )
const podcastDetailPage = page(
    () => import('@/features/podcasts/detail/PodcastDetailPage'),
    (module) => module.PodcastDetailPage,
)
const discoverPage = page(
    () => import('@/features/discover/DiscoverPage'),
    (module) => module.DiscoverPage,
)

const podcastRoutes = (onlyFavorites: boolean): RouteObject[] => [
    { index: true, lazy: podcastsPage(onlyFavorites) },
    { path: ':id/episodes', lazy: podcastDetailPage },
    { path: ':id/episodes/:podcastid', lazy: podcastDetailPage },
]

export const routes: RouteObject[] = [
    {
        path: '/',
        element: <Root />,
        // Errors outside a page (header, sidebar, player) replace the whole layout...
        errorElement: <RouteError />,
        children: [
            {
                // ...errors in a page only replace the page.
                errorElement: <RouteError />,
                children: [
                    { index: true, element: <Navigate to="home" replace /> },
                    {
                        path: 'home',
                        element: <HomePageSelector />,
                        children: [
                            { index: true, element: <Navigate to="view" replace /> },
                            {
                                path: 'view',
                                lazy: page(
                                    () => import('@/features/episodes/HomePage'),
                                    (module) => module.Homepage,
                                ),
                            },
                            {
                                path: 'playlist',
                                children: [
                                    { index: true, element: <PlaylistPage /> },
                                    {
                                        path: ':id',
                                        lazy: page(
                                            () => import('@/features/playlists/PlaylistDetailPage'),
                                            (module) => module.PlaylistDetailPage,
                                        ),
                                    },
                                ],
                            },
                        ],
                    },
                    {
                        path: 'podcasts',
                        children: [
                            ...podcastRoutes(false),
                            {
                                path: 'search',
                                lazy: page(
                                    () => import('@/features/episodes/EpisodeSearchPage'),
                                    (module) => module.EpisodeSearchPage,
                                ),
                            },
                        ],
                    },
                    { path: 'favorites', children: podcastRoutes(true) },
                    {
                        path: 'discover',
                        children: [
                            { index: true, lazy: discoverPage },
                            { path: ':tab', lazy: discoverPage },
                        ],
                    },
                    {
                        path: 'inbox',
                        lazy: page(
                            () => import('@/features/episodes/InboxPage'),
                            (module) => module.InboxPage,
                        ),
                    },
                    {
                        path: 'waiting-list',
                        lazy: page(
                            () => import('@/features/episodes/WaitingListPage'),
                            (module) => module.WaitingListPage,
                        ),
                    },
                    {
                        path: 'episodes',
                        lazy: page(
                            () => import('@/features/episodes/EpisodesArchivePage'),
                            (module) => module.EpisodesArchivePage,
                        ),
                    },
                    {
                        path: 'timeline',
                        lazy: page(
                            () => import('@/features/episodes/TimelinePage'),
                            (module) => module.Timeline,
                        ),
                    },
                    {
                        path: 'stats',
                        lazy: page(
                            () => import('@/features/statistics/StatisticsPage'),
                            (module) => module.StatisticsPage,
                        ),
                    },
                    {
                        path: 'info',
                        lazy: page(
                            () => import('@/features/admin/SystemInfoPage'),
                            (module) => module.SystemInfoPage,
                        ),
                    },
                    {
                        path: 'settings',
                        lazy: page(
                            () => import('@/features/settings/SettingsPage'),
                            (module) => module.SettingsPage,
                        ),
                        children: [
                            { index: true, element: <Navigate to="retention" replace /> },
                            { path: 'retention', element: <SettingsData /> },
                            { path: 'opml', element: <SettingsOPMLExport /> },
                            { path: 'naming', element: <SettingsNaming /> },
                            { path: 'podcasts', element: <SettingsPodcastDelete /> },
                            { path: 'rescan', element: <SettingsRescan /> },
                            { path: 'gpodder', element: <GPodderIntegration /> },
                            { path: 'mopidy', element: <MopidyIntegration /> },
                            { path: 'events', element: <SettingsEvents /> },
                        ],
                    },
                    {
                        path: 'administration',
                        lazy: page(
                            () => import('@/features/admin/UserAdminPage'),
                            (module) => module.UserAdminPage,
                        ),
                        children: [
                            { index: true, element: <Navigate to="users" replace /> },
                            { path: 'users', element: <UserAdminUsers /> },
                            { path: 'invites', element: <UserAdminInvites /> },
                        ],
                    },
                    { path: 'profile', element: <UserManagementPage /> },
                    { path: 'tags', element: <TagsPage /> },
                ],
            },
        ],
    },
    { path: '/login', element: <Login />, errorElement: <RouteError /> },
    { path: '/invite/:id', element: <AcceptInvite />, errorElement: <RouteError /> },
]

export const router = createBrowserRouter(routes, { basename: import.meta.env.BASE_URL })
