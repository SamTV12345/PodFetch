import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { Loading } from '@/components/Loading'
import { useRequiredParam } from '@/hooks/useRequiredParam'
import { $api } from '@/lib/http'
import { PodcastEpisodeList } from './PodcastEpisodeList'
import { PodcastHeader } from './PodcastHeader'

/** `podcasts/:id/episodes` (and `…/episodes/:podcastid` to jump to one episode). */
export const PodcastDetailPage = () => {
    const id = useRequiredParam('id')
    const { podcastid: linkedEpisodeId } = useParams()
    const [onlyUnplayed, setOnlyUnplayed] = useState(false)
    const podcast = $api.useQuery('get', '/api/v1/podcasts/{id}', { params: { path: { id } } })

    if (!podcast.data) {
        return <Loading />
    }

    return (
        <div>
            <PodcastHeader podcast={podcast.data} onlyUnplayed={onlyUnplayed} />
            <PodcastEpisodeList
                podcast={podcast.data}
                onlyUnplayed={onlyUnplayed}
                onOnlyUnplayedChange={setOnlyUnplayed}
                linkedEpisodeId={linkedEpisodeId}
            />
        </div>
    )
}
