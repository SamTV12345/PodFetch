import { ArrowDown, ArrowUp, Check, GripVertical, Plus, Search, X } from 'lucide-react'
import { type DragEvent, type FormEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Artwork } from '@/components/Artwork'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { CustomInput } from '@/components/CustomInput'
import { Spinner } from '@/components/Spinner'
import { TabButtons } from '@/components/TabButtons'
import { DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { $api } from '@/lib/http'
import { formatTime } from '@/lib/time'
import { cn } from '@/lib/utils'
import type { components } from '../../../schema'
import { PlaylistCover } from './PlaylistCover'
import { playlistSummary } from './playlistStats'
import { DEFAULT_RULES, SmartRulesEditor } from './SmartRulesEditor'
import { type PlaylistDraft, type PlaylistEpisode, useSavePlaylist } from './usePlaylistMutations'

type Source = 'search' | 'waiting' | 'latest'

const iconButton =
    'grid h-8 w-8 flex-none place-items-center rounded-md text-muted-foreground transition-colors hover:bg-accent hover:text-foreground disabled:opacity-30 disabled:hover:bg-transparent'

/** Date and length of an episode, e.g. "12. März 2026 · 48 min". */
const EpisodeMeta = ({ episode }: { episode: components['schemas']['PodcastEpisodeDto'] }) => {
    const { t } = useTranslation()
    const minutes = Math.round(episode.total_time / 60)
    return (
        <span className="block truncate text-xs text-muted-foreground">
            {[formatTime(episode.date_of_recording), minutes > 0 ? t('minutes-short', { count: minutes }) : null]
                .filter(Boolean)
                .join(' · ')}
        </span>
    )
}

type PickerRowProps = {
    item: PlaylistEpisode
    added: boolean
    onToggle: () => void
}

/** An episode that can go into the playlist; once in, the same button takes it out again. */
const PickerRow = ({ item, added, onToggle }: PickerRowProps) => {
    const { t } = useTranslation()
    const episode = item.podcastEpisode
    return (
        <li className="flex items-center gap-3 border-b border-border px-3 py-2.5 last:border-b-0">
            <Artwork sources={[episode.local_image_url]} className="h-10 w-10 flex-none rounded-md object-cover" />
            <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-medium text-foreground">{episode.name}</span>
                <EpisodeMeta episode={episode} />
            </span>
            <button
                type="button"
                onClick={onToggle}
                aria-pressed={added}
                aria-label={t(added ? 'remove-from-playlist' : 'add-to-playlist')}
                title={t(added ? 'remove-from-playlist' : 'add-to-playlist')}
                className={cn(
                    'grid h-8 w-8 flex-none place-items-center rounded-full border transition-colors active:scale-95',
                    added
                        ? 'border-primary bg-primary text-primary-foreground hover:bg-primary/90'
                        : 'border-input bg-card text-foreground hover:border-primary hover:text-primary',
                )}
            >
                {added ? <Check size={15} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}
            </button>
        </li>
    )
}

/** Search across all podcasts. */
const useSearchSource = (term: string) => {
    const query = useDebouncedValue(term.trim(), 400)
    const search = $api.useQuery(
        'get',
        '/api/v1/podcasts/{podcast}/query',
        { params: { path: { podcast: query } } },
        { enabled: query.length > 0 },
    )
    const items: PlaylistEpisode[] = query ? (search.data ?? []).map((podcastEpisode) => ({ podcastEpisode })) : []
    return { items, loading: search.isFetching, query }
}

type SourcesProps = {
    isAdded: (item: PlaylistEpisode) => boolean
    onToggle: (item: PlaylistEpisode) => void
}

/** Where episodes come from: a search, the waiting list, or the newest episodes. */
const EpisodeSources = ({ isAdded, onToggle }: SourcesProps) => {
    const { t } = useTranslation()
    const [source, setSource] = useState<Source>('search')
    const [term, setTerm] = useState('')
    const search = useSearchSource(term)
    const waiting = $api.useQuery('get', '/api/v1/episodes/waiting-list', {}, { enabled: source === 'waiting' })
    const latest = $api.useQuery(
        'get',
        '/api/v1/podcasts/timeline',
        { params: { query: { favoredOnly: false, notListened: false, favoredEpisodes: false } } },
        { enabled: source === 'latest' },
    )

    const { items, loading, hint } =
        source === 'search'
            ? {
                  items: search.items,
                  loading: search.loading,
                  hint: search.query
                      ? t('no-results-found-for-term', { term: search.query })
                      : t('playlist-search-hint'),
              }
            : source === 'waiting'
              ? { items: waiting.data ?? [], loading: waiting.isPending, hint: t('waiting-list-empty') }
              : {
                    items: (latest.data?.data ?? []).map((entry) => ({
                        podcastEpisode: entry.podcast_episode,
                        podcastHistoryItem: entry.history,
                    })),
                    loading: latest.isPending,
                    hint: t('discover-no-results'),
                }

    return (
        <section aria-labelledby="playlist-sources" className="flex flex-col gap-3 md:min-h-0">
            <h3 id="playlist-sources" className="text-sm font-semibold text-foreground">
                {t('playlist-add-episodes')}
            </h3>
            <TabButtons
                variant="pill"
                value={source}
                onChange={setSource}
                tabs={[
                    { value: 'search', label: t('search') },
                    { value: 'waiting', label: t('waiting-list') },
                    { value: 'latest', label: t('latest-episodes') },
                ]}
            />
            {source === 'search' && (
                <div className="relative flex items-center">
                    <Search size={16} className="absolute left-3 text-muted-foreground" aria-hidden="true" />
                    <CustomInput
                        className="w-full pl-9"
                        aria-label={t('search-episodes')}
                        placeholder={t('search-episodes')}
                        value={term}
                        onChange={(event) => setTerm(event.target.value)}
                    />
                </div>
            )}
            <div className="max-h-72 min-h-40 overflow-y-auto rounded-xl border border-border bg-card md:max-h-none md:min-h-0 md:flex-1">
                {loading ? (
                    <div className="grid h-full min-h-48 place-items-center">
                        <Spinner className="h-8 w-8" />
                    </div>
                ) : items.length === 0 ? (
                    <p className="p-4 text-sm text-muted-foreground">{hint}</p>
                ) : (
                    <ul aria-label={t('playlist-add-episodes')}>
                        {items.map((item) => (
                            <PickerRow
                                key={item.podcastEpisode.id}
                                item={item}
                                added={isAdded(item)}
                                onToggle={() => onToggle(item)}
                            />
                        ))}
                    </ul>
                )}
            </div>
        </section>
    )
}

type DraftListProps = {
    items: PlaylistEpisode[]
    onChange: (items: PlaylistEpisode[]) => void
}

/** The playlist as it will be saved: drag or use the arrows to reorder. */
const DraftList = ({ items, onChange }: DraftListProps) => {
    const { t } = useTranslation()
    const [dragged, setDragged] = useState<number>()

    const move = (from: number, to: number) => {
        if (to < 0 || to >= items.length || from === to) return
        const next = [...items]
        const [item] = next.splice(from, 1)
        if (item) next.splice(to, 0, item)
        onChange(next)
    }

    return (
        <section aria-labelledby="playlist-draft" className="flex flex-col gap-3 md:min-h-0">
            <div className="flex items-center gap-3">
                <PlaylistCover items={items} className="h-14 w-14 rounded-lg" />
                <div className="min-w-0">
                    <h3 id="playlist-draft" className="text-sm font-semibold text-foreground">
                        {t('playlist-in-playlist')}
                    </h3>
                    <span className="text-xs text-muted-foreground">
                        {items.length > 0 ? playlistSummary(t, items) : t('playlist-empty-short')}
                    </span>
                </div>
            </div>
            <div className="max-h-72 min-h-40 overflow-y-auto rounded-xl border border-border bg-card md:max-h-none md:min-h-0 md:flex-1">
                {items.length === 0 ? (
                    <p className="p-4 text-sm text-muted-foreground">{t('playlist-draft-hint')}</p>
                ) : (
                    <ol aria-label={t('playlist-in-playlist')}>
                        {items.map((item, index) => (
                            // biome-ignore lint/a11y/noNoninteractiveElementInteractions: dragging is a mouse shortcut for the arrow buttons
                            <li
                                key={item.podcastEpisode.id}
                                draggable
                                onDragStart={(event: DragEvent) => {
                                    event.dataTransfer.effectAllowed = 'move'
                                    setDragged(index)
                                }}
                                onDragOver={(event) => {
                                    if (dragged !== undefined && dragged !== index) event.preventDefault()
                                }}
                                onDrop={(event) => {
                                    event.preventDefault()
                                    if (dragged !== undefined) move(dragged, index)
                                    setDragged(undefined)
                                }}
                                onDragEnd={() => setDragged(undefined)}
                                className={cn(
                                    'flex items-center gap-2 border-b border-border py-2 pl-1.5 pr-2 last:border-b-0',
                                    dragged === index && 'opacity-40',
                                )}
                            >
                                <GripVertical
                                    size={16}
                                    className="flex-none cursor-grab text-muted-foreground"
                                    aria-hidden="true"
                                />
                                <span className="w-5 flex-none text-right text-xs tabular-nums text-muted-foreground">
                                    {index + 1}
                                </span>
                                <span className="min-w-0 flex-1">
                                    <span className="block truncate text-sm font-medium text-foreground">
                                        {item.podcastEpisode.name}
                                    </span>
                                    <EpisodeMeta episode={item.podcastEpisode} />
                                </span>
                                <button
                                    type="button"
                                    className={iconButton}
                                    disabled={index === 0}
                                    onClick={() => move(index, index - 1)}
                                    aria-label={t('move-up')}
                                    title={t('move-up')}
                                >
                                    <ArrowUp size={15} aria-hidden="true" />
                                </button>
                                <button
                                    type="button"
                                    className={iconButton}
                                    disabled={index === items.length - 1}
                                    onClick={() => move(index, index + 1)}
                                    aria-label={t('move-down')}
                                    title={t('move-down')}
                                >
                                    <ArrowDown size={15} aria-hidden="true" />
                                </button>
                                <button
                                    type="button"
                                    className={cn(iconButton, 'hover:text-destructive')}
                                    onClick={() => onChange(items.filter((_, i) => i !== index))}
                                    aria-label={t('remove-from-playlist')}
                                    title={t('remove-from-playlist')}
                                >
                                    <X size={15} aria-hidden="true" />
                                </button>
                            </li>
                        ))}
                    </ol>
                )}
            </div>
        </section>
    )
}

type PlaylistEditorProps = {
    /** The playlist to edit; without one the editor creates a new playlist. */
    playlist: components['schemas']['PlaylistDto'] | undefined
    onDone: () => void
}

/** Name, episodes to pick from, and the playlist being built — all on one screen. */
export const PlaylistEditor = ({ playlist, onDone }: PlaylistEditorProps) => {
    const { t } = useTranslation()
    const [draft, setDraft] = useState<PlaylistDraft>({
        name: playlist?.name ?? '',
        items: playlist?.rules ? [] : (playlist?.items ?? []),
        rules: playlist?.rules ?? null,
    })
    // The rules picked last, so switching back and forth keeps them.
    const [lastRules, setLastRules] = useState(playlist?.rules ?? DEFAULT_RULES)
    const smart = Boolean(draft.rules)
    const savePlaylist = useSavePlaylist(playlist?.id)
    const canSave = draft.name.trim().length > 0 && (smart || draft.items.length > 0)
    const addedIds = new Set(draft.items.map((item) => item.podcastEpisode.id))

    const toggle = (item: PlaylistEpisode) =>
        setDraft({
            ...draft,
            items: addedIds.has(item.podcastEpisode.id)
                ? draft.items.filter((other) => other.podcastEpisode.id !== item.podcastEpisode.id)
                : [...draft.items, item],
        })

    const submit = (event: FormEvent) => {
        event.preventDefault()
        if (canSave) savePlaylist.mutate(draft, { onSuccess: onDone })
    }

    return (
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col gap-5">
            <div className="flex flex-col gap-1.5 pr-8">
                <DialogTitle>{t(playlist ? 'playlist-edit' : 'playlist-new')}</DialogTitle>
                <DialogDescription>{t('playlist-page-description')}</DialogDescription>
            </div>

            <div className="flex flex-col gap-1.5">
                <label htmlFor="playlist-name" className="text-sm font-medium text-foreground">
                    {t('playlist-name')}
                </label>
                <CustomInput
                    id="playlist-name"
                    autoFocus={!playlist}
                    className="h-11 w-full text-base"
                    placeholder={t('playlist-name-placeholder')}
                    value={draft.name}
                    onChange={(event) => setDraft({ ...draft, name: event.target.value })}
                />
            </div>

            <div className="flex flex-col gap-1.5">
                <TabButtons
                    variant="pill"
                    value={smart ? 'smart' : 'manual'}
                    onChange={(mode) => {
                        if (draft.rules) setLastRules(draft.rules)
                        setDraft({ ...draft, rules: mode === 'smart' ? lastRules : null })
                    }}
                    tabs={[
                        { value: 'manual', label: t('playlist-manual') },
                        { value: 'smart', label: t('playlist-smart') },
                    ]}
                />
                {smart && <p className="text-xs text-muted-foreground">{t('playlist-smart-hint')}</p>}
            </div>

            {draft.rules ? (
                <SmartRulesEditor rules={draft.rules} onChange={(rules) => setDraft({ ...draft, rules })} />
            ) : (
                <div className="grid min-h-0 flex-1 grid-cols-1 gap-5 overflow-y-auto md:h-[26rem] md:flex-none md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] md:overflow-visible">
                    <EpisodeSources isAdded={(item) => addedIds.has(item.podcastEpisode.id)} onToggle={toggle} />
                    <DraftList items={draft.items} onChange={(items) => setDraft({ ...draft, items })} />
                </div>
            )}

            <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border pt-4">
                {!canSave && (
                    <span className="mr-auto text-xs text-muted-foreground">
                        {t(smart ? 'playlist-smart-save-hint' : 'playlist-save-hint')}
                    </span>
                )}
                <CustomButtonSecondary type="button" onClick={onDone}>
                    {t('cancel')}
                </CustomButtonSecondary>
                <CustomButtonPrimary type="submit" loading={savePlaylist.isPending} disabled={!canSave}>
                    {t(playlist ? 'save' : 'create-playlist')}
                </CustomButtonPrimary>
            </div>
        </form>
    )
}
