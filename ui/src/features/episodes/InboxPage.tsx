import { Inbox } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmModal } from '@/components/ConfirmModal'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { EmptyState } from '@/components/EmptyState'
import { InfiniteScrollSentinel } from '@/components/InfiniteScrollSentinel'
import { PageHeader } from '@/components/PageHeader'
import { ListCard } from '@/components/Panel'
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
            <PageHeader
                title={t('inbox')}
                description={t('inbox-subtitle')}
                actions={
                    items.length > 0 && (
                        <CustomButtonSecondary onClick={() => setConfirmOpen(true)}>
                            {t('clear-inbox')}
                        </CustomButtonSecondary>
                    )
                }
            />

            {inbox.isSuccess && items.length === 0 ? (
                <EmptyState icon={<Inbox size={22} aria-hidden="true" />} title={t('inbox-empty')} />
            ) : (
                <>
                    <ListCard>
                        {items.map((item) => (
                            <EpisodeTriageRow
                                key={item.podcastEpisode.id}
                                item={item}
                                onQueue={() => triage.mutate({ item, status: 'queued' })}
                                onDismiss={() => triage.mutate({ item, status: 'dismissed' })}
                            />
                        ))}
                    </ListCard>
                    <InfiniteScrollSentinel
                        className="h-1 w-full"
                        onEnter={() => inbox.fetchNextPage()}
                        disabled={!inbox.hasNextPage || inbox.isFetchingNextPage}
                    />
                </>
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
