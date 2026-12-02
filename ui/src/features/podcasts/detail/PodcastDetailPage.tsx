import { useState } from 'react'
import { useParams } from 'react-router-dom'
import { Loading } from '@/components/Loading'
import { PodcastEpisodeAlreadyPlayed } from '@/features/player/PodcastEpisodeAlreadyPlayed'
import { useRequiredParam } from '@/hooks/useRequiredParam'
import { $api } from '@/lib/http'
import { PodcastEpisodeList } from './PodcastEpisodeList'
import { PodcastHeader } from './PodcastHeader'
import { PodcastSummary } from './PodcastSummary'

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
        <div className="max-w-4xl">
            <PodcastEpisodeAlreadyPlayed />
            <PodcastHeader podcast={podcast.data} onlyUnplayed={onlyUnplayed} onOnlyUnplayedChange={setOnlyUnplayed} />
            {podcast.data.summary && <PodcastSummary html={podcast.data.summary} />}
            <PodcastEpisodeList podcast={podcast.data} onlyUnplayed={onlyUnplayed} linkedEpisodeId={linkedEpisodeId} />
        </div>
    )
}
