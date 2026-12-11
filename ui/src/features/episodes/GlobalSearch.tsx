import { keepPreviousData } from '@tanstack/react-query'
import { Search, X } from 'lucide-react'
import { type KeyboardEvent, type ReactNode, useId, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate } from 'react-router-dom'
import { SafeHtml } from '@/components/SafeHtml'
import { Spinner } from '@/components/Spinner'
import { formatTimestamp } from '@/features/player/PodcastEpisodeTranscript'
import { usePlayback } from '@/features/player/usePlayback'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { $api } from '@/lib/http'
import { plainText } from '@/lib/plainText'
import { formatTime } from '@/lib/time'
import { cn } from '@/lib/utils'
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

/** [text] with each occurrence of [query] in bold, as the transcript hits are. */
const Highlight = ({ text, query }: { text: string; query: string }) => {
    const lower = text.toLocaleLowerCase()
    const needle = query.toLocaleLowerCase()
    if (!needle || !lower.includes(needle)) return <>{text}</>
    const parts: ReactNode[] = []
    let from = 0
    for (let at = lower.indexOf(needle); at !== -1; at = lower.indexOf(needle, from)) {
        parts.push(text.slice(from, at))
        parts.push(
            <b key={at} className="font-semibold text-foreground">
                {text.slice(at, at + needle.length)}
            </b>,
        )
        from = at + needle.length
    }
    parts.push(text.slice(from))
    return <>{parts}</>
}

const Cover = ({ src }: { src: string }) => (
    <img alt="" src={src} loading="lazy" className="size-10 shrink-0 rounded-md bg-muted object-cover" />
)

const Group = ({ id, title, children }: { id: string; title: string; children: ReactNode }) => (
    // A group of options in the listbox; a fieldset is for form controls.
    // biome-ignore lint/a11y/useSemanticElements: listbox groups are role="group"
    <div role="group" aria-labelledby={id} className="flex min-w-0 flex-col py-1">
        <div id={id} className="px-3 pt-2 pb-1 text-xs font-medium text-muted-foreground">
            {title}
        </div>
        {children}
    </div>
)

type SearchOption = { key: string; select: () => void }

type GlobalSearchProps = {
    /** Called after a result was opened or started, e.g. to close the dialog. */
    onDone?: () => void
    /** Closes the search without picking anything; shows a close button when given. */
    onCancel?: () => void
}

/**
 * Searches the subscriptions, episode titles and descriptions and everything
 * said in the episodes (transcripts) at once, like a command palette: type,
 * move with the arrow keys, open with Enter.
 */
export const GlobalSearch = ({ onDone = () => undefined, onCancel }: GlobalSearchProps) => {
    const { t } = useTranslation()
    const navigate = useNavigate()
    const { playEpisode } = usePlayback()
    const ids = useId()
    const inputRef = useRef<HTMLInputElement>(null)
    const [text, setText] = useState('')
    const query = useDebouncedValue(text.trim(), 250)
    const enabled = query.length > 0
    // The active row belongs to one query; a new query starts at the top again.
    const [active, setActive] = useState({ query: '', index: 0 })

    // Keep showing the last results while the next ones load, so the list doesn't flicker.
    const keep = { enabled, placeholderData: keepPreviousData }
    const podcasts = $api.useQuery('get', '/api/v1/podcasts', {}, { enabled })
    const episodes = $api.useQuery(
        'get',
        '/api/v1/podcasts/{podcast}/query',
        { params: { path: { podcast: query } } },
        keep,
    )
    const transcripts = $api.useQuery(
        'get',
        '/api/v1/transcripts/search',
        { params: { query: { q: query, page: 0 } } },
        keep,
    )

    const podcastById = new Map((podcasts.data ?? []).map((podcast) => [podcast.id, podcast]))
    const showing = text.trim().length > 0
    const foundPodcasts = showing
        ? (podcasts.data ?? []).filter((p) => matches(p, text.trim())).slice(0, MAX_PODCASTS)
        : []
    const foundEpisodes = showing && enabled ? (episodes.data ?? []).slice(0, MAX_EPISODES) : []
    const foundInTranscripts = showing && enabled ? (transcripts.data ?? []).slice(0, MAX_TRANSCRIPT_EPISODES) : []

    const fetching = enabled && (podcasts.isFetching || episodes.isFetching || transcripts.isFetching)
    const settled = enabled && query === text.trim() && !fetching
    const nothingFound = settled && foundPodcasts.length + foundEpisodes.length + foundInTranscripts.length === 0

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

    // Every row the arrow keys move through, in the order they are shown.
    const options: SearchOption[] = []
    const option = (key: string, select: () => void) => {
        const index = options.push({ key, select }) - 1
        const isActive = index === activeIndex()
        return {
            id: `${ids}-${key}`,
            role: 'option' as const,
            'aria-selected': isActive,
            'data-active': isActive,
            onClick: select,
            onPointerMove: () => {
                if (!isActive) setActive({ query, index })
            },
        }
    }
    const activeIndex = () => (active.query === query ? active.index : 0)

    const rowClass =
        'flex w-full min-w-0 cursor-pointer items-center gap-3 rounded-lg px-3 py-2 text-left data-[active=true]:bg-foreground/8'

    const results = (
        <>
            {foundPodcasts.length > 0 && (
                <Group id={`${ids}-podcasts`} title={t('search-section-podcasts')}>
                    {foundPodcasts.map((podcast) => (
                        <div
                            key={podcast.id}
                            className={rowClass}
                            {...option(`p-${podcast.id}`, () => openPodcast(podcast))}
                        >
                            <Cover src={podcast.image_url} />
                            <span className="flex min-w-0 flex-1 flex-col">
                                <span className="truncate text-foreground">
                                    <Highlight text={podcast.name} query={text.trim()} />
                                </span>
                                {podcast.author && (
                                    <span className="truncate text-sm text-muted-foreground">
                                        <Highlight text={podcast.author} query={text.trim()} />
                                    </span>
                                )}
                            </span>
                        </div>
                    ))}
                </Group>
            )}

            {foundInTranscripts.length > 0 && (
                <Group id={`${ids}-transcripts`} title={t('search-section-transcripts')}>
                    {foundInTranscripts.map((group) => (
                        <div key={group.episodeId} className="flex min-w-0 flex-col">
                            <div
                                className={rowClass}
                                {...option(`t-${group.episodeId}`, () => openEpisode(group.episode))}
                            >
                                <Cover src={group.episode.image_url} />
                                <span className="flex min-w-0 flex-1 flex-col">
                                    <span className="truncate text-foreground">{group.episode.name}</span>
                                    <span className="truncate text-sm text-muted-foreground">
                                        {subtitle(group.episode)}
                                    </span>
                                </span>
                            </div>
                            {group.hits.slice(0, MAX_HITS_PER_EPISODE).map((hit) => (
                                // The spread below makes it an option, which takes a label.
                                // biome-ignore lint/a11y/useAriaPropsSupportedByRole: role comes from option()
                                <div
                                    key={`${hit.transcriptId}-${hit.startMs ?? ''}-${hit.snippet}`}
                                    aria-label={
                                        hit.startMs == null
                                            ? t('play')
                                            : t('search-play-at', { time: formatTimestamp(hit.startMs) })
                                    }
                                    className={cn(rowClass, 'items-baseline gap-2 py-1.5 pl-16')}
                                    {...option(
                                        `h-${group.episodeId}-${hit.transcriptId}-${hit.startMs ?? hit.rank}`,
                                        () => playAt(group.episode, hit.startMs),
                                    )}
                                >
                                    {hit.startMs != null && (
                                        <span className="w-11 shrink-0 text-xs font-medium tabular-nums text-primary">
                                            {formatTimestamp(hit.startMs)}
                                        </span>
                                    )}
                                    <SafeHtml
                                        as="span"
                                        className="line-clamp-1 min-w-0 text-sm text-muted-foreground [&_b]:font-semibold [&_b]:text-foreground"
                                        html={hit.snippet}
                                        sanitize={snippetToSafeHtml}
                                    />
                                </div>
                            ))}
                        </div>
                    ))}
                </Group>
            )}

            {foundEpisodes.length > 0 && (
                <Group id={`${ids}-episodes`} title={t('search-section-episodes')}>
                    {foundEpisodes.map((episode) => (
                        <div
                            key={episode.id}
                            className={rowClass}
                            {...option(`e-${episode.id}`, () => openEpisode(episode))}
                        >
                            <Cover src={episode.image_url} />
                            <span className="flex min-w-0 flex-1 flex-col">
                                <span className="truncate text-foreground">
                                    <Highlight text={episode.name} query={text.trim()} />
                                </span>
                                <span className="truncate text-sm text-muted-foreground">
                                    {[subtitle(episode), plainText(episode.description)].filter(Boolean).join(' — ')}
                                </span>
                            </span>
                        </div>
                    ))}
                </Group>
            )}
        </>
    )

    const index = Math.min(activeIndex(), Math.max(options.length - 1, 0))
    const activeId = options[index] ? `${ids}-${options[index].key}` : undefined

    const move = (by: number) => {
        if (options.length === 0) return
        const next = (index + by + options.length) % options.length
        setActive({ query, index: next })
        requestAnimationFrame(() =>
            document.getElementById(`${ids}-${options[next]?.key}`)?.scrollIntoView({ block: 'nearest' }),
        )
    }

    const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'ArrowDown') {
            event.preventDefault()
            move(1)
        } else if (event.key === 'ArrowUp') {
            event.preventDefault()
            move(-1)
        } else if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
            event.preventDefault()
            options[index]?.select()
        }
    }

    return (
        <div className="flex min-h-0 w-full min-w-0 flex-1 flex-col">
            <div className="flex h-14 shrink-0 items-center gap-3 border-b border-border px-4">
                {fetching ? (
                    <Spinner className="size-[18px] shrink-0" />
                ) : (
                    <Search size={18} className="shrink-0 text-muted-foreground" aria-hidden="true" />
                )}
                <input
                    ref={inputRef}
                    role="combobox"
                    aria-expanded={options.length > 0}
                    aria-controls={`${ids}-list`}
                    aria-activedescendant={activeId}
                    aria-autocomplete="list"
                    aria-label={t('search-everything')}
                    placeholder={t('search-everything')}
                    autoComplete="off"
                    spellCheck={false}
                    enterKeyHint="search"
                    className="h-full min-w-0 flex-1 bg-transparent text-base text-foreground outline-none placeholder:text-subtle-foreground"
                    value={text}
                    onChange={(event) => setText(event.target.value)}
                    onKeyDown={onKeyDown}
                />
                {text && (
                    <button
                        type="button"
                        aria-label={t('search-clear')}
                        className="grid size-7 shrink-0 cursor-pointer place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-foreground"
                        onClick={() => {
                            setText('')
                            inputRef.current?.focus()
                        }}
                    >
                        <X size={16} aria-hidden="true" />
                    </button>
                )}
                {onCancel && (
                    <>
                        <button
                            type="button"
                            className="shrink-0 cursor-pointer text-sm text-primary sm:hidden"
                            onClick={onCancel}
                        >
                            {t('cancel')}
                        </button>
                        <button
                            type="button"
                            aria-label={t('search-close')}
                            className="hidden shrink-0 cursor-pointer rounded-md border border-border px-1.5 py-0.5 font-sans text-xs text-muted-foreground hover:text-foreground sm:block"
                            onClick={onCancel}
                        >
                            Esc
                        </button>
                    </>
                )}
            </div>

            <div
                id={`${ids}-list`}
                role="listbox"
                aria-label={t('search')}
                className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-2"
            >
                {!showing && <p className="px-3 py-8 text-center text-sm text-muted-foreground">{t('search-hint')}</p>}
                {nothingFound && (
                    <p className="px-3 py-8 text-center text-sm text-muted-foreground">
                        {t('no-results-found-for')} "<span className="text-foreground">{query}</span>"
                    </p>
                )}
                {showing && results}
            </div>

            {options.length > 0 && (
                <div className="hidden shrink-0 items-center gap-4 border-t border-border px-4 py-2 text-xs text-muted-foreground sm:flex">
                    <span className="flex items-center gap-1.5">
                        <kbd className="rounded border border-border px-1 font-sans">↑</kbd>
                        <kbd className="rounded border border-border px-1 font-sans">↓</kbd>
                        {t('search-navigate')}
                    </span>
                    <span className="flex items-center gap-1.5">
                        <kbd className="rounded border border-border px-1 font-sans">↵</kbd>
                        {t('search-open')}
                    </span>
                </div>
            )}
        </div>
    )
}
