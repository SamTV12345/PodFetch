import { useMemo } from 'react'
import { useTranslation } from 'react-i18next'
import { Heading1 } from '@/components/Heading1'
import { InfiniteScrollSentinel } from '@/components/InfiniteScrollSentinel'
import { useTriageList } from './api'
import { EpisodeTriageRow } from './EpisodeTriageRow'

export const EpisodesArchivePage = () => {
    const { t } = useTranslation()
    const archive = useTriageList('/api/v1/episodes/archive')
    const items = useMemo(() => archive.data?.pages.flat() ?? [], [archive.data])

    return (
        <div>
            <Heading1>{t('episodes-archive')}</Heading1>
            <p className="text-sm text-muted-foreground mt-1 mb-8">{t('episodes-archive-subtitle')}</p>

            {archive.isSuccess && items.length === 0 ? (
                <p className="text-muted-foreground">{t('episodes-archive-empty')}</p>
            ) : (
                <div>
                    {items.map((item) => (
                        <EpisodeTriageRow key={item.podcastEpisode.id} item={item} />
                    ))}
                    <InfiniteScrollSentinel
                        className="h-1 w-full"
                        onEnter={() => archive.fetchNextPage()}
                        disabled={!archive.hasNextPage || archive.isFetchingNextPage}
                    />
                </div>
            )}
        </div>
    )
}
