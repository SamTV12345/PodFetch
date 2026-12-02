import type { FC } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useParams } from 'react-router-dom'
import { Heading1 } from '@/components/Heading1'
import { LocaleBar } from './LocaleBar'
import { CategoriesTab, ChartsTab, ForYouTab, TrendingTab } from './tabs'

const TABS = {
    'for-you': { labelKey: 'discover-for-you', Content: ForYouTab },
    trending: { labelKey: 'discover-trending', Content: TrendingTab },
    charts: { labelKey: 'discover-charts', Content: ChartsTab },
    categories: { labelKey: 'discover-categories', Content: CategoriesTab },
} as const

type Tab = keyof typeof TABS

const isTab = (value: string | undefined): value is Tab => value !== undefined && value in TABS

/** Podcast suggestions; the tab is part of the URL (`/discover/:tab`). */
export const DiscoverPage: FC = () => {
    const { t } = useTranslation()
    const navigate = useNavigate()
    const { tab: tabParam } = useParams<{ tab?: string }>()
    const tab: Tab = isTab(tabParam) ? tabParam : 'for-you'
    const { Content } = TABS[tab]

    return (
        <div className="p-4 md:p-8">
            <Heading1>{t('discover')}</Heading1>
            <LocaleBar />

            <div role="tablist" className="flex gap-2 mt-6 mb-4 border-b border-border">
                {(Object.keys(TABS) as Tab[]).map((key) => (
                    <button
                        key={key}
                        type="button"
                        role="tab"
                        aria-selected={tab === key}
                        onClick={() => navigate(`/discover/${key}`)}
                        className={`px-4 py-2 text-sm font-medium border-b-2 transition-colors ${
                            tab === key
                                ? 'text-foreground border-foreground'
                                : 'text-muted-foreground border-transparent hover:text-foreground'
                        }`}
                    >
                        {t(TABS[key].labelKey)}
                    </button>
                ))}
            </div>

            <Content />
        </div>
    )
}
