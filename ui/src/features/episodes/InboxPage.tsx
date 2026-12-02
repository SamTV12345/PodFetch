import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmModal } from '@/components/ConfirmModal'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { Heading1 } from '@/components/Heading1'
import { InfiniteScrollSentinel } from '@/components/InfiniteScrollSentinel'
import { useTriageList } from './api'
import { EpisodeTriageRow } from './EpisodeTriageRow'
import { useClearInbox, useTriage } from './useTriage'

export const InboxPage = () => {
    const { t } = useTranslation()
    const inbox = useTriageList('/api/v1/episodes/inbox')
    const items = inbox.data?.pages.flat() ?? []
    const triage = useTriage('inbox')
    const clearInbox = useClearInbox()
    const [confirmOpen, setConfirmOpen] = useState(false)

    return (
        <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
                <div>
                    <Heading1>{t('inbox')}</Heading1>
                    <p className="text-sm text-muted-foreground mt-1">{t('inbox-subtitle')}</p>
                </div>
                {items.length > 0 && (
                    <CustomButtonPrimary onClick={() => setConfirmOpen(true)}>{t('clear-inbox')}</CustomButtonPrimary>
                )}
            </div>

            {inbox.isSuccess && items.length === 0 ? (
                <p className="text-muted-foreground">{t('inbox-empty')}</p>
            ) : (
                <div>
                    {items.map((item) => (
                        <EpisodeTriageRow
                            key={item.podcastEpisode.id}
                            item={item}
                            onQueue={() => triage.mutate({ item, status: 'queued' })}
                            onDismiss={() => triage.mutate({ item, status: 'dismissed' })}
                        />
                    ))}
                    <InfiniteScrollSentinel
                        className="h-1 w-full"
                        onEnter={() => inbox.fetchNextPage()}
                        disabled={!inbox.hasNextPage || inbox.isFetchingNextPage}
                    />
                </div>
            )}

            <ConfirmModal
                open={confirmOpen}
                onOpenChange={setConfirmOpen}
                headerText={t('clear-inbox')}
                bodyText={t('clear-inbox-confirm')}
                acceptText={t('clear-inbox')}
                rejectText={t('cancel')}
                onAccept={() => {
                    setConfirmOpen(false)
                    clearInbox.mutate()
                }}
            />
        </div>
    )
}
