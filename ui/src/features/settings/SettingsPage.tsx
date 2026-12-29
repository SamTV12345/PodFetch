import { useTranslation } from 'react-i18next'
import { Outlet, useMatches } from 'react-router-dom'
import { HorizontalScroll } from '@/components/HorizontalScroll'
import { PageHeader } from '@/components/PageHeader'
import { TabNav } from '@/components/TabNav'
import { getConfigFromHtmlFile } from '@/lib/config'

export const SettingsPage = () => {
    const { t } = useTranslation()
    // Tables use the full width; forms stay narrow enough to read.
    const wide = useMatches().some((match) => (match.handle as { wide?: boolean } | undefined)?.wide)
    const mopidyEnabled = getConfigFromHtmlFile()?.mopidyIntegrationEnabled ?? false
    const tabs = [
        { to: 'retention', label: t('data-retention') },
        { to: 'opml', label: t('opml-export') },
        { to: 'naming', label: t('podcast-naming') },
        { to: 'notifications', label: t('notification-channels') },
        { to: 'transcription', label: t('transcription') },
        { to: 'podcasts', label: t('manage-podcasts') },
        { to: 'rescan', label: t('rescan-audio-files') },
        { to: 'gpodder', label: t('manage-gpodder-podcasts') },
        { to: 'events', label: t('events') },
        ...(mopidyEnabled ? [{ to: 'mopidy', label: t('manage-mopidy-servers') }] : []),
    ]

    return (
        <div>
            <PageHeader title={t('settings')} className="mb-4" />
            <HorizontalScroll className="mb-8 py-2">
                <TabNav label={t('settings')} items={tabs} />
            </HorizontalScroll>
            <div className={wide ? undefined : 'max-w-(--breakpoint-md)'}>
                <Outlet />
            </div>
        </div>
    )
}
