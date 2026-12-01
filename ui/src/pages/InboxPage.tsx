import { useQueryClient } from '@tanstack/react-query'
import { useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useSnackbar } from '@/utils/toast'
import type { components } from '../../schema'
import { removeFromTriageList, useTriageList } from '../api/episodes'
import { getKey } from '../api/queryKeys'
import { ConfirmModal } from '../components/ConfirmModal'
import { CustomButtonPrimary } from '../components/CustomButtonPrimary'
import { EpisodeTriageRow } from '../components/EpisodeTriageRow'
import { Heading1 } from '../components/Heading1'
import { InfiniteScrollSentinel } from '../components/InfiniteScrollSentinel'
import { $api } from '../utils/http'

type Item = components['schemas']['PodcastEpisodeWithHistory']

export const InboxPage = () => {
    const { t } = useTranslation()
    const { enqueueSnackbar } = useSnackbar()
    const queryClient = useQueryClient()
    const inbox = useTriageList('/api/v1/episodes/inbox')
    const items = useMemo(() => inbox.data?.pages.flat() ?? [], [inbox.data])
    const [confirmOpen, setConfirmOpen] = useState(false)
    const triageMutation = $api.useMutation('put', '/api/v1/episodes/{id}/triage')
    const clearMutation = $api.useMutation('post', '/api/v1/episodes/inbox/clear')

    const triage = async (item: Item, status: 'queued' | 'dismissed') => {
        await triageMutation.mutateAsync({
            params: { path: { id: item.podcastEpisode.id } },
            body: { status },
        })
        removeFromTriageList(queryClient, '/api/v1/episodes/inbox', item.podcastEpisode.id)
        if (status === 'queued') {
            void queryClient.invalidateQueries({ queryKey: getKey('/api/v1/episodes/waiting-list') })
        }
        enqueueSnackbar(t(status === 'queued' ? 'episode-queued' : 'episode-dismissed'), {
            variant: 'success',
        })
    }

    const clearInbox = async () => {
        setConfirmOpen(false)
        await clearMutation.mutateAsync({})
        removeFromTriageList(queryClient, '/api/v1/episodes/inbox', 'all')
        enqueueSnackbar(t('inbox-cleared'), { variant: 'success' })
    }

    return (
        <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-8">
                <div>
                    <Heading1>{t('inbox')}</Heading1>
                    <p className="text-sm ui-text-muted mt-1">{t('inbox-subtitle')}</p>
                </div>
                {items.length > 0 && (
                    <CustomButtonPrimary onClick={() => setConfirmOpen(true)}>{t('clear-inbox')}</CustomButtonPrimary>
                )}
            </div>

            {inbox.isSuccess && items.length === 0 ? (
                <p className="ui-text-muted">{t('inbox-empty')}</p>
            ) : (
                <div>
                    {items.map((item) => (
                        <EpisodeTriageRow
                            key={item.podcastEpisode.id}
                            item={item}
                            onQueue={() => triage(item, 'queued')}
                            onDismiss={() => triage(item, 'dismissed')}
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
                onAccept={clearInbox}
            />
        </div>
    )
}
