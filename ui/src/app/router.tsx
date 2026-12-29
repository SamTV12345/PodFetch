import type { ComponentType } from 'react'
import { createBrowserRouter, Navigate, type RouteObject } from 'react-router-dom'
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
                                    {
                                        index: true,
                                        lazy: page(
                                            () => import('@/features/playlists/PlaylistPage'),
                                            (module) => module.PlaylistPage,
                                        ),
                                    },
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
                            {
                                path: 'retention',
                                lazy: page(
                                    () => import('@/features/settings/SettingsData'),
                                    (module) => module.SettingsData,
                                ),
                            },
                            {
                                path: 'opml',
                                lazy: page(
                                    () => import('@/features/settings/SettingsOPMLExport'),
                                    (module) => module.SettingsOPMLExport,
                                ),
                            },
                            {
                                path: 'naming',
                                lazy: page(
                                    () => import('@/features/settings/SettingsNaming'),
                                    (module) => module.SettingsNaming,
                                ),
                            },
                            {
                                path: 'notifications',
                                lazy: page(
                                    () => import('@/features/settings/notifications/SettingsNotifications'),
                                    (module) => module.SettingsNotifications,
                                ),
                            },
                            {
                                path: 'transcription',
                                lazy: page(
                                    () => import('@/features/settings/SettingsTranscription'),
                                    (module) => module.SettingsTranscription,
                                ),
                            },
                            {
                                path: 'podcasts',
                                lazy: page(
                                    () => import('@/features/settings/SettingsPodcastDelete'),
                                    (module) => module.SettingsPodcastDelete,
                                ),
                            },
                            {
                                path: 'rescan',
                                lazy: page(
                                    () => import('@/features/settings/SettingsRescan'),
                                    (module) => module.SettingsRescan,
                                ),
                            },
                            {
                                path: 'gpodder',
                                handle: { wide: true },
                                lazy: page(
                                    () => import('@/features/profile/GPodderIntegration'),
                                    (module) => module.GPodderIntegration,
                                ),
                            },
                            {
                                path: 'mopidy',
                                handle: { wide: true },
                                lazy: page(
                                    () => import('@/features/profile/mopidy/MopidyIntegration'),
                                    (module) => module.MopidyIntegration,
                                ),
                            },
                            {
                                path: 'events',
                                handle: { wide: true },
                                lazy: page(
                                    () => import('@/features/settings/events/SettingsEvents'),
                                    (module) => module.SettingsEvents,
                                ),
                            },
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
                            {
                                path: 'users',
                                lazy: page(
                                    () => import('@/features/admin/users/UserAdminUsers'),
                                    (module) => module.UserAdminUsers,
                                ),
                            },
                            {
                                path: 'invites',
                                lazy: page(
                                    () => import('@/features/admin/invites/UserAdminInvites'),
                                    (module) => module.UserAdminInvites,
                                ),
                            },
                        ],
                    },
                    {
                        path: 'profile',
                        lazy: page(
                            () => import('@/features/profile/ProfilePage'),
                            (module) => module.UserManagementPage,
                        ),
                    },
                    {
                        path: 'tags',
                        lazy: page(
                            () => import('@/features/tags/TagsPage'),
                            (module) => module.TagsPage,
                        ),
                    },
                ],
            },
        ],
    },
    {
        path: '/login',
        lazy: page(
            () => import('@/features/auth/Login'),
            (module) => module.Login,
        ),
        errorElement: <RouteError />,
    },
    {
        path: '/invite/:id',
        lazy: page(
            () => import('@/features/auth/AcceptInvite'),
            (module) => module.AcceptInvite,
        ),
        errorElement: <RouteError />,
    },
]

export const router = createBrowserRouter(routes, { basename: import.meta.env.BASE_URL })
