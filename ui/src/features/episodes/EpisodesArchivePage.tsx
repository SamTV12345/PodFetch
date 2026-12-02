import { Archive } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { EmptyState } from '@/components/EmptyState'
import { InfiniteScrollSentinel } from '@/components/InfiniteScrollSentinel'
import { PageHeader } from '@/components/PageHeader'
import { ListCard } from '@/components/Panel'
import { useTriageList } from './api'
import { EpisodeTriageRow } from './EpisodeTriageRow'

export const EpisodesArchivePage = () => {
    const { t } = useTranslation()
    const archive = useTriageList('/api/v1/episodes/archive')
    const items = archive.data?.pages.flat() ?? []

    return (
        <div>
            <PageHeader title={t('episodes-archive')} description={t('episodes-archive-subtitle')} />

            {archive.isSuccess && items.length === 0 ? (
                <EmptyState icon={<Archive size={22} aria-hidden="true" />} title={t('episodes-archive-empty')} />
            ) : (
                <>
                    <ListCard>
                        {items.map((item) => (
                            <EpisodeTriageRow key={item.podcastEpisode.id} item={item} />
                        ))}
                    </ListCard>
                    <InfiniteScrollSentinel
                        className="h-1 w-full"
                        onEnter={() => archive.fetchNextPage()}
                        disabled={!archive.hasNextPage || archive.isFetchingNextPage}
                    />
                </>
            )}
        </div>
    )
}
