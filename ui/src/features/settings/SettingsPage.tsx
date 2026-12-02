import { useTranslation } from 'react-i18next'
import { Outlet } from 'react-router-dom'
import { Heading1 } from '@/components/Heading1'
import { TabNav } from '@/components/TabNav'
import { getConfigFromHtmlFile } from '@/lib/config'

export const SettingsPage = () => {
    const { t } = useTranslation()
    const mopidyEnabled = getConfigFromHtmlFile()?.mopidyIntegrationEnabled ?? false
    const tabs = [
        { to: 'retention', label: t('data-retention') },
        { to: 'opml', label: t('opml-export') },
        { to: 'naming', label: t('podcast-naming') },
        { to: 'podcasts', label: t('manage-podcasts') },
        { to: 'rescan', label: t('rescan-audio-files') },
        { to: 'gpodder', label: t('manage-gpodder-podcasts') },
        { to: 'events', label: t('events') },
        ...(mopidyEnabled ? [{ to: 'mopidy', label: t('manage-mopidy-servers') }] : []),
    ]

    return (
        <div>
            <Heading1 className="mb-10">{t('settings')}</Heading1>
            {/* Scrolls sideways within the viewport minus padding (and the sidebar from md on). */}
            <TabNav
                label={t('settings')}
                items={tabs}
                className="scrollbox-x mb-10 py-2 w-[calc(100vw-2rem)] xs:w-[calc(100vw-4rem)] md:w-[calc(100vw-18rem-4rem)]"
            />
            <div className="max-w-(--breakpoint-md)">
                <Outlet />
            </div>
        </div>
    )
}
