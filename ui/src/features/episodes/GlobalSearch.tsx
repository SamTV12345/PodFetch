import { Search } from 'lucide-react'
import { type ReactNode, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { CustomInput } from '@/components/CustomInput'
import { SafeHtml } from '@/components/SafeHtml'
import { Spinner } from '@/components/Spinner'
import { formatTimestamp } from '@/features/player/PodcastEpisodeTranscript'
import { usePlayback } from '@/features/player/usePlayback'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { $api } from '@/lib/http'
import { plainText } from '@/lib/plainText'
import { formatTime } from '@/lib/time'
import type { components } from '../../../schema'

type Episode = components['schemas']['PodcastEpisodeDto']
type Podcast = components['schemas']['PodcastDto']

const MAX_PODCASTS = 4
const MAX_EPISODES = 6
const MAX_TRANSCRIPT_EPISODES = 4
const MAX_HITS_PER_EPISODE = 2

/**
 * The backend marks transcript matches with plain `<b>`/`</b>`. Escape
 * everything else so transcript text can never inject markup, then restore
 * only the bold tags.
 */
export const snippetToSafeHtml = (snippet: string) => {
    const escaped = snippet.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    return {
        __html: escaped.replaceAll('&lt;b&gt;', '<b>').replaceAll('&lt;/b&gt;', '</b>'),
    }
}

const matches = (podcast: Podcast, query: string) => {
    const needle = query.toLocaleLowerCase()
    return (
        podcast.name.toLocaleLowerCase().includes(needle) || (podcast.author ?? '').toLocaleLowerCase().includes(needle)
    )
}

const minutes = (seconds: number) => (seconds > 0 ? `${Math.max(1, Math.round(seconds / 60))} min` : '')

const Section = ({ title, children }: { title: string; children: ReactNode }) => (
    <section aria-label={title} className="flex min-w-0 flex-col gap-1">
        <h3 className="px-2 pb-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">{title}</h3>
        <ul className="flex min-w-0 flex-col">{children}</ul>
    </section>
)

const rowClass =
    'flex w-full min-w-0 items-center gap-3 rounded-lg p-2 text-left transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-2 focus-visible:outline-ring cursor-pointer'

const Cover = ({ src, size = 'size-12' }: { src: string; size?: string }) => (
    <img alt="" src={src} loading="lazy" className={`${size} shrink-0 rounded-md object-cover bg-muted`} />
)

type GlobalSearchProps = {
    /** Called after a result was opened or started, e.g. to close the dialog. */
    onDone?: () => void
}

/**
 * Searches the subscriptions, episode titles and descriptions and everything
 * said in the episodes (transcripts) at once and shows a short list of each.
 */
export const GlobalSearch = ({ onDone = () => undefined }: GlobalSearchProps) => {
    const { t } = useTranslation()
    const navigate = useNavigate()
    const { playEpisode } = usePlayback()
    const [text, setText] = useState('')
    const query = useDebouncedValue(text.trim(), 300)
    const enabled = query.length > 0

    const podcasts = $api.useQuery('get', '/api/v1/podcasts', {}, { enabled })
    const episodes = $api.useQuery(
        'get',
        '/api/v1/podcasts/{podcast}/query',
        { params: { path: { podcast: query } } },
        { enabled },
    )
    const transcripts = $api.useQuery(
        'get',
        '/api/v1/transcripts/search',
        { params: { query: { q: query, page: 0 } } },
        { enabled },
    )

    const podcastById = new Map((podcasts.data ?? []).map((podcast) => [podcast.id, podcast]))
    const foundPodcasts = enabled ? (podcasts.data ?? []).filter((p) => matches(p, query)).slice(0, MAX_PODCASTS) : []
    const foundEpisodes = enabled ? (episodes.data ?? []).slice(0, MAX_EPISODES) : []
    const foundInTranscripts = enabled ? (transcripts.data ?? []).slice(0, MAX_TRANSCRIPT_EPISODES) : []

    const loading = enabled && (podcasts.isLoading || episodes.isLoading || transcripts.isLoading)
    const nothingFound =
        enabled && !loading && foundPodcasts.length + foundEpisodes.length + foundInTranscripts.length === 0

    const openPodcast = (podcast: Podcast) => {
        onDone()
        navigate(`/podcasts/${podcast.id}/episodes`)
    }
    const openEpisode = (episode: Episode) => {
        onDone()
        navigate(`/podcasts/${episode.podcast_id}/episodes/${episode.id}`)
    }
    const playAt = (episode: Episode, startMs?: number | null) => {
        onDone()
        void playEpisode({ podcastEpisode: episode, podcastHistoryItem: null }, { seconds: (startMs ?? 0) / 1000 })
    }
    const subtitle = (episode: Episode) =>
        [podcastById.get(episode.podcast_id)?.name, formatTime(episode.date_of_recording), minutes(episode.total_time)]
            .filter(Boolean)
            .join(' · ')

    return (
        <div className="flex min-h-0 w-full min-w-0 flex-col gap-3">
            <div className="relative mr-8 flex items-center">
                <CustomInput
                    className="h-12 w-full pl-10 text-base"
                    aria-label={t('search-everything')}
                    placeholder={t('search-everything')}
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                />
                <Search size={18} className="absolute left-3 text-muted-foreground" aria-hidden="true" />
            </div>

            {loading && (
                <div className="grid place-items-center p-6">
                    <Spinner className="size-8" />
                </div>
            )}

            {nothingFound && (
                <p className="p-3 text-center text-muted-foreground">
                    {t('no-results-found-for')} "<span className="text-foreground">{query}</span>"
                </p>
            )}

            {enabled && !loading && !nothingFound && (
                <div className="flex min-w-0 max-h-[min(36rem,calc(100vh-10rem))] flex-col gap-5 overflow-y-auto overflow-x-hidden pr-1 scrollbox-y">
                    {foundPodcasts.length > 0 && (
                        <Section title={t('search-section-podcasts')}>
                            {foundPodcasts.map((podcast) => (
                                <li key={podcast.id}>
                                    <button type="button" className={rowClass} onClick={() => openPodcast(podcast)}>
                                        <Cover src={podcast.image_url} size="size-10" />
                                        <span className="flex min-w-0 flex-1 flex-col">
                                            <span className="truncate font-medium text-foreground">{podcast.name}</span>
                                            {podcast.author && (
                                                <span className="truncate text-sm text-muted-foreground">
                                                    {podcast.author}
                                                </span>
                                            )}
                                        </span>
                                    </button>
                                </li>
                            ))}
                        </Section>
                    )}

                    {foundInTranscripts.length > 0 && (
                        <Section title={t('search-section-transcripts')}>
                            {foundInTranscripts.map((group) => (
                                <li key={group.episodeId} className="flex gap-3 rounded-lg p-2">
                                    <Cover src={group.episode.image_url} />
                                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                                        <button
                                            type="button"
                                            className="truncate rounded-sm text-left font-medium text-foreground hover:underline focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
                                            onClick={() => openEpisode(group.episode)}
                                        >
                                            {group.episode.name}
                                        </button>
                                        <span className="truncate text-sm text-muted-foreground">
                                            {subtitle(group.episode)}
                                        </span>
                                        {group.hits.slice(0, MAX_HITS_PER_EPISODE).map((hit) => (
                                            <button
                                                type="button"
                                                key={`${hit.transcriptId}-${hit.startMs ?? ''}-${hit.snippet}`}
                                                aria-label={
                                                    hit.startMs == null
                                                        ? t('play')
                                                        : t('search-play-at', { time: formatTimestamp(hit.startMs) })
                                                }
                                                className="flex items-baseline gap-2 rounded-md px-1 py-0.5 text-left transition-colors hover:bg-muted focus-visible:outline-2 focus-visible:outline-ring cursor-pointer"
                                                onClick={() => playAt(group.episode, hit.startMs)}
                                            >
                                                {hit.startMs != null && (
                                                    <span className="shrink-0 rounded bg-primary/15 px-1.5 py-0.5 text-xs font-medium tabular-nums text-primary">
                                                        {formatTimestamp(hit.startMs)}
                                                    </span>
                                                )}
                                                <SafeHtml
                                                    as="span"
                                                    className="line-clamp-2 text-sm text-foreground/80 [&_b]:font-semibold [&_b]:text-foreground"
                                                    html={hit.snippet}
                                                    sanitize={snippetToSafeHtml}
                                                />
                                            </button>
                                        ))}
                                    </div>
                                </li>
                            ))}
                        </Section>
                    )}

                    {foundEpisodes.length > 0 && (
                        <Section title={t('search-section-episodes')}>
                            {foundEpisodes.map((episode) => (
                                <li key={episode.id}>
                                    <button type="button" className={rowClass} onClick={() => openEpisode(episode)}>
                                        <Cover src={episode.image_url} />
                                        <span className="flex min-w-0 flex-1 flex-col">
                                            <span className="truncate font-medium text-foreground">{episode.name}</span>
                                            <span className="truncate text-sm text-muted-foreground">
                                                {subtitle(episode)}
                                            </span>
                                            <span className="truncate text-sm text-foreground/70">
                                                {plainText(episode.description)}
                                            </span>
                                        </span>
                                    </button>
                                </li>
                            ))}
                        </Section>
                    )}
                </div>
            )}
        </div>
    )
}
