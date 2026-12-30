import { ArrowDown, ArrowUp, ListPlus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { ConfirmModal } from '@/components/ConfirmModal'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { EmptyState } from '@/components/EmptyState'
import { Loading } from '@/components/Loading'
import { PageHeader } from '@/components/PageHeader'
import { ListCard } from '@/components/Panel'
import { usePlayback } from '@/features/player/usePlayback'
import { formatDuration, remainingSeconds } from '@/features/playlists/playlistStats'
import { useReorder } from '@/hooks/useReorder'
import { $api } from '@/lib/http'
import { cn } from '@/lib/utils'
import { EpisodeTriageRow } from './EpisodeTriageRow'
import { useArrangeWaitingList, useClearWaitingList, useTriage } from './useTriage'

const moveButton =
    'grid h-6 w-7 place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-30 disabled:hover:bg-transparent'

export const WaitingListPage = () => {
    const { t } = useTranslation()
    const waiting = $api.useQuery('get', '/api/v1/episodes/waiting-list')
    const items = waiting.data ?? []
    const triage = useTriage('waiting-list')
    const arrange = useArrangeWaitingList()
    const clear = useClearWaitingList()
    const { playList } = usePlayback()
    const { move, dragProps, dragged } = useReorder(items, (next) => arrange.mutate(next))
    const [confirmOpen, setConfirmOpen] = useState(false)
    const remaining = remainingSeconds(items)
    const summary = [
        t('episode-count', { count: items.length }),
        remaining >= 60 && t('time-left', { time: formatDuration(t, remaining) }),
    ]

    return (
        <div>
            <PageHeader
                title={t('waiting-list')}
                description={items.length > 0 ? summary.filter(Boolean).join(' · ') : t('waiting-list-subtitle')}
                actions={
                    items.length > 0 && (
                        <CustomButtonSecondary onClick={() => setConfirmOpen(true)}>
                            {t('clear-waiting-list')}
                        </CustomButtonSecondary>
                    )
                }
            />

            {waiting.isPending ? (
                <Loading />
            ) : items.length === 0 ? (
                <EmptyState
                    icon={<ListPlus size={22} aria-hidden="true" />}
                    title={t('up-next-empty-title')}
                    description={t('up-next-empty-body')}
                    action={
                        <Link
                            to="/inbox"
                            className="flex h-10 items-center rounded-lg border border-input px-4 text-sm text-foreground transition-colors hover:bg-accent"
                        >
                            {t('open-inbox')}
                        </Link>
                    }
                />
            ) : (
                <ListCard>
                    {items.map((item, index) => (
                        <div
                            key={item.podcastEpisode.id}
                            {...dragProps(index)}
                            className={cn('border-b border-border last:border-b-0', dragged === index && 'opacity-40')}
                        >
                            <EpisodeTriageRow
                                item={item}
                                leading={
                                    <span className="-ml-2 -mr-1 flex flex-none flex-col">
                                        <button
                                            type="button"
                                            className={moveButton}
                                            disabled={index === 0}
                                            onClick={() => move(index, index - 1)}
                                            aria-label={t('move-up')}
                                            title={t('move-up')}
                                        >
                                            <ArrowUp size={15} aria-hidden="true" />
                                        </button>
                                        <button
                                            type="button"
                                            className={moveButton}
                                            disabled={index === items.length - 1}
                                            onClick={() => move(index, index + 1)}
                                            aria-label={t('move-down')}
                                            title={t('move-down')}
                                        >
                                            <ArrowDown size={15} aria-hidden="true" />
                                        </button>
                                    </span>
                                }
                                onPlay={() => void playList(items, index, 'resume-or-restart')}
                                onArchive={() => triage.mutate({ item, status: 'archived' })}
                                onDismiss={() => triage.mutate({ item, status: 'dismissed' })}
                            />
                        </div>
                    ))}
                </ListCard>
            )}

            <ConfirmModal
                open={confirmOpen}
                onOpenChange={setConfirmOpen}
                headerText={t('clear-waiting-list')}
                bodyText={t('clear-waiting-list-confirm')}
                acceptText={t('clear-waiting-list')}
                rejectText={t('cancel')}
                onAccept={() => {
                    setConfirmOpen(false)
                    clear.mutate()
                }}
            />
        </div>
    )
}
