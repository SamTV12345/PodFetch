import { ListPlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { EmptyState } from '@/components/EmptyState'
import { Loading } from '@/components/Loading'
import { PageHeader } from '@/components/PageHeader'
import { ListCard } from '@/components/Panel'
import { $api } from '@/lib/http'
import { EpisodeTriageRow } from './EpisodeTriageRow'
import { useTriage } from './useTriage'

export const WaitingListPage = () => {
    const { t } = useTranslation()
    const waiting = $api.useQuery('get', '/api/v1/episodes/waiting-list')
    const triage = useTriage('waiting-list')

    return (
        <div>
            <PageHeader title={t('waiting-list')} description={t('waiting-list-subtitle')} />

            {waiting.isPending ? (
                <Loading />
            ) : !waiting.data?.length ? (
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
                    {waiting.data.map((item) => (
                        <EpisodeTriageRow
                            key={item.podcastEpisode.id}
                            item={item}
                            onArchive={() => triage.mutate({ item, status: 'archived' })}
                            onDismiss={() => triage.mutate({ item, status: 'dismissed' })}
                        />
                    ))}
                </ListCard>
            )}
        </div>
    )
}
