import { useTranslation } from 'react-i18next'
import { Heading1 } from '@/components/Heading1'
import { Loading } from '@/components/Loading'
import { $api } from '@/lib/http'
import { EpisodeTriageRow } from './EpisodeTriageRow'
import { useTriage } from './useTriage'

export const WaitingListPage = () => {
    const { t } = useTranslation()
    const waiting = $api.useQuery('get', '/api/v1/episodes/waiting-list')
    const triage = useTriage('waiting-list')

    return (
        <div>
            <Heading1>{t('waiting-list')}</Heading1>
            <p className="text-sm text-muted-foreground mt-1 mb-8">{t('waiting-list-subtitle')}</p>

            {waiting.isPending ? (
                <Loading />
            ) : !waiting.data?.length ? (
                <p className="text-muted-foreground">{t('waiting-list-empty')}</p>
            ) : (
                waiting.data.map((item) => (
                    <EpisodeTriageRow
                        key={item.podcastEpisode.id}
                        item={item}
                        onArchive={() => triage.mutate({ item, status: 'archived' })}
                        onDismiss={() => triage.mutate({ item, status: 'dismissed' })}
                    />
                ))
            )}
        </div>
    )
}
