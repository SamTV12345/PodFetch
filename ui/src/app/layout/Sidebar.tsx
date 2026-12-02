import {
    Archive,
    BarChart2,
    Compass,
    Heart,
    Home,
    Inbox,
    ListChecks,
    Menu as MenuIcon,
    Mic,
    Podcast,
    Search,
    Sparkles,
    Tag,
    X,
} from 'lucide-react'
import { useTranslation } from 'react-i18next'
import useCommon from '../CommonSlice'
import { SidebarItem } from './SidebarItem'

const ICON_SIZE = 18

export const Sidebar = () => {
    const sidebarCollapsed = useCommon((state) => state.sidebarCollapsed)
    const setSidebarCollapsed = useCommon((state) => state.setSidebarCollapsed)
    const { t } = useTranslation()

    return (
        <aside
            className={`fixed md:static bg-sidebar text-sidebar-foreground h-full px-6 py-8 transition-[left] w-72 z-20 ${sidebarCollapsed ? '-left-72' : 'left-0 shadow-sidebar md:shadow-none'}`}
            id="primary-navigation"
        >
            {/* Burger menu */}
            <button
                type="button"
                aria-label={t(sidebarCollapsed ? 'open-menu' : 'close-menu')}
                aria-expanded={!sidebarCollapsed}
                aria-controls="primary-navigation"
                className="flex md:hidden items-center justify-center fixed left-0 top-0 bg-foreground hover:opacity-90 cursor-pointer text-background h-16 w-16 rounded-br-lg shadow-raised hover:shadow-lifted transition-all z-10"
                onClick={() => {
                    setSidebarCollapsed(!sidebarCollapsed)
                }}
            >
                {sidebarCollapsed ? <MenuIcon size={32} aria-hidden="true" /> : <X size={32} aria-hidden="true" />}
            </button>

            <span className="flex item-center gap-2 mb-10 px-4 py-3 opacity-0 md:opacity-100 transition-opacity">
                <Mic className="text-foreground" size={22} aria-hidden="true" />
                <span className="font-bold">Podfetch</span>
            </span>

            <nav aria-label={t('sidebar-navigation')}>
                <ul className="flex flex-col gap-2">
                    <SidebarItem icon={<Home size={ICON_SIZE} />} path="./home" translationKey="homepage" />
                    <SidebarItem
                        icon={<Podcast size={ICON_SIZE} />}
                        path="podcasts"
                        translationKey="all-subscriptions"
                    />
                    <SidebarItem icon={<Compass size={ICON_SIZE} />} path="discover" translationKey="discover" />
                    <SidebarItem icon={<Heart size={ICON_SIZE} />} path="favorites" translationKey="favorites" />
                    <SidebarItem icon={<Sparkles size={ICON_SIZE} />} path="timeline" translationKey="timeline" />
                    <SidebarItem
                        icon={<Inbox size={ICON_SIZE} />}
                        path="inbox"
                        translationKey="inbox"
                        spaceBefore={true}
                    />
                    <SidebarItem
                        icon={<ListChecks size={ICON_SIZE} />}
                        path="waiting-list"
                        translationKey="waiting-list"
                    />
                    <SidebarItem
                        icon={<Archive size={ICON_SIZE} />}
                        path="episodes"
                        translationKey="episodes-archive"
                    />
                    <SidebarItem icon={<BarChart2 size={ICON_SIZE} />} path="stats" translationKey="stats-title" />
                    <SidebarItem icon={<Tag size={ICON_SIZE} />} path="tags" translationKey="tag_other" />

                    {/* Touch devices have no Ctrl+F for the search dialog. */}
                    <SidebarItem
                        className="hidden pointer-coarse:block"
                        icon={<Search size={ICON_SIZE} />}
                        path="/podcasts/search"
                        translationKey="search-episodes"
                    />
                </ul>
            </nav>
        </aside>
    )
}
