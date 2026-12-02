import { Menu as MenuIcon, Mic, X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { $api } from '@/lib/http'
import useCommon from '../CommonSlice'
import { LanguageDropdown } from './I18nDropdown'
import { SidebarGroup, SidebarItem } from './SidebarItem'
import { ThemeSelector } from './ThemeSelector'

/** How many episodes wait in the inbox; nothing while it is empty. */
const InboxCount = () => {
    const { t } = useTranslation()
    const count = $api.useQuery('get', '/api/v1/episodes/inbox/count').data?.count ?? 0
    if (count === 0) return null
    return (
        <span className="text-xs tabular-nums text-muted-foreground">
            <span aria-hidden="true">{count > 999 ? '999+' : count}</span>
            <span className="sr-only">{t('inbox-count', { count })}</span>
        </span>
    )
}

export const Sidebar = () => {
    const sidebarCollapsed = useCommon((state) => state.sidebarCollapsed)
    const setSidebarCollapsed = useCommon((state) => state.setSidebarCollapsed)
    const { t } = useTranslation()

    return (
        <aside
            className={`fixed md:sticky top-0 flex flex-col gap-6 bg-sidebar text-sidebar-foreground h-dvh overflow-y-auto border-r border-sidebar-border px-3.5 py-5 transition-[left] w-62 z-20 ${sidebarCollapsed ? '-left-62' : 'left-0 shadow-sidebar md:shadow-none'}`}
            id="primary-navigation"
        >
            {/* Burger menu */}
            <button
                type="button"
                aria-label={t(sidebarCollapsed ? 'open-menu' : 'close-menu')}
                aria-expanded={!sidebarCollapsed}
                aria-controls="primary-navigation"
                className="flex md:hidden items-center justify-center fixed left-4 top-3.5 z-30 h-10 w-10 rounded-lg border border-input bg-card text-foreground hover:bg-accent transition-colors"
                onClick={() => {
                    setSidebarCollapsed(!sidebarCollapsed)
                }}
            >
                {sidebarCollapsed ? <MenuIcon size={20} aria-hidden="true" /> : <X size={20} aria-hidden="true" />}
            </button>

            <span className="flex items-center gap-2.5 px-2 py-1 pl-14 md:pl-2">
                <span className="grid h-7 w-7 place-items-center rounded-md bg-foreground text-background">
                    <Mic size={16} strokeWidth={2.2} aria-hidden="true" />
                </span>
                <span className="font-heading text-lg font-semibold">PodFetch</span>
            </span>

            <nav aria-label={t('sidebar-navigation')} className="flex flex-col gap-5.5">
                <SidebarGroup label={t('nav-listen')}>
                    <SidebarItem path="home/view" translationKey="homepage" />
                    <SidebarItem path="inbox" translationKey="inbox" trailing={<InboxCount />} />
                    <SidebarItem path="timeline" translationKey="timeline" />
                    <SidebarItem path="waiting-list" translationKey="waiting-list" />
                </SidebarGroup>
                <SidebarGroup label={t('nav-library')}>
                    <SidebarItem path="podcasts" translationKey="all-subscriptions" />
                    <SidebarItem path="favorites" translationKey="favorites" />
                    <SidebarItem path="home/playlist" translationKey="playlists" />
                    <SidebarItem path="episodes" translationKey="episodes-archive" />
                    <SidebarItem path="tags" translationKey="tag_other" />
                </SidebarGroup>
                <SidebarGroup label={t('nav-explore')}>
                    <SidebarItem path="discover" translationKey="discover" />
                    <SidebarItem path="stats" translationKey="stats-title" />
                </SidebarGroup>
            </nav>

            <div className="mt-auto flex flex-col gap-3 px-2.5 pt-4">
                <span className="text-[0.6875rem] font-semibold uppercase tracking-[0.06em] text-muted-foreground">
                    {t('preferences')}
                </span>
                <LanguageDropdown />
                <ThemeSelector />
            </div>
        </aside>
    )
}
