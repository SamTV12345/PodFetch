import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { Loading } from '@/components/Loading'
import type { EpisodeFilter } from '@/features/episodes/api'
import { useRequiredParam } from '@/hooks/useRequiredParam'
import { $api } from '@/lib/http'
import { PodcastEpisodeList } from './PodcastEpisodeList'
import { PodcastHeader } from './PodcastHeader'

/** `podcasts/:id/episodes` (and `…/episodes/:podcastid` to jump to one episode). */
export const PodcastDetailPage = () => {
    const id = useRequiredParam('id')
    const { podcastid: linkedEpisodeId } = useParams()
    const [filter, setFilter] = useState<EpisodeFilter>('all')
    const podcast = $api.useQuery('get', '/api/v1/podcasts/{id}', { params: { path: { id } } })

    if (!podcast.data) {
        return <Loading />
    }

    return (
        <div>
            <PodcastHeader podcast={podcast.data} filter={filter} />
            <PodcastEpisodeList
                podcast={podcast.data}
                filter={filter}
                onFilterChange={setFilter}
                linkedEpisodeId={linkedEpisodeId}
            />
        </div>
    )
}
