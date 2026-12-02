import { lazy } from 'react'

export const PodcastViewLazyLoad = lazy(() =>
    import('@/features/podcasts/PodcastsPage').then((module) => {
        return { default: module.Podcasts }
    }),
)

export const PodcastDetailViewLazyLoad = lazy(() =>
    import('@/features/podcasts/detail/PodcastDetailPage').then((module) => {
        return { default: module.PodcastDetailPage }
    }),
)

export const PodcastInfoViewLazyLoad = lazy(() =>
    import('@/features/admin/SystemInfoPage').then((module) => {
        return { default: module.SystemInfoPage }
    }),
)

export const SettingsViewLazyLoad = lazy(() =>
    import('@/features/settings/SettingsPage').then((module) => {
        return { default: module.SettingsPage }
    }),
)

export const UserAdminViewLazyLoad = lazy(() =>
    import('@/features/admin/UserAdminPage').then((module) => {
        return { default: module.UserAdminPage }
    }),
)

export const TimeLineViewLazyLoad = lazy(() =>
    import('@/features/episodes/TimelinePage').then((module) => {
        return { default: module.Timeline }
    }),
)

export const EpisodeSearchViewLazyLoad = lazy(() =>
    import('@/features/episodes/EpisodeSearchPage').then((module) => {
        return { default: module.EpisodeSearchPage }
    }),
)

export const PlaylistViewLazyLoad = lazy(() =>
    import('@/features/playlists/PlaylistDetailPage').then((module) => {
        return { default: module.PlaylistDetailPage }
    }),
)

export const HomepageViewLazyLoad = lazy(() =>
    import('@/features/episodes/HomePage').then((module) => {
        return { default: module.Homepage }
    }),
)

export const StatisticsViewLazyLoad = lazy(() =>
    import('@/features/statistics/StatisticsPage').then((module) => {
        return { default: module.StatisticsPage }
    }),
)

export const DiscoverViewLazyLoad = lazy(() =>
    import('@/features/discover/DiscoverPage').then((module) => {
        return { default: module.DiscoverPage }
    }),
)

export const InboxViewLazyLoad = lazy(() =>
    import('@/features/episodes/InboxPage').then((module) => {
        return { default: module.InboxPage }
    }),
)

export const WaitingListViewLazyLoad = lazy(() =>
    import('@/features/episodes/WaitingListPage').then((module) => {
        return { default: module.WaitingListPage }
    }),
)

export const EpisodesArchiveViewLazyLoad = lazy(() =>
    import('@/features/episodes/EpisodesArchivePage').then((module) => {
        return { default: module.EpisodesArchivePage }
    }),
)
