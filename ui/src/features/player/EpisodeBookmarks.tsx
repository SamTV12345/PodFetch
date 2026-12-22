import { useQueryClient } from '@tanstack/react-query'
import { Bookmark, Trash2 } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { CustomInput } from '@/components/CustomInput'
import { IconButton } from '@/components/IconButton'
import { $api } from '@/lib/http'
import { getKey } from '@/lib/queryKeys'
import { enqueueSnackbar } from '@/lib/toast'
import type { components } from '../../../schema'
import useAudioPlayer from './AudioPlayerSlice'
import { formatTimestamp } from './PodcastEpisodeTranscript'
import { usePlayback } from './usePlayback'

const BOOKMARKS = '/api/v1/podcasts/episodes/{id}/bookmarks'
const MAX_NOTE_LENGTH = 500

const timeOf = (seconds: number) => formatTimestamp(seconds * 1000)

/** The user's bookmarks in the playing episode: set one at the current time, play from one, delete one. */
export const EpisodeBookmarks = ({
    podcastEpisode,
}: {
    podcastEpisode: components['schemas']['PodcastEpisodeDto']
}) => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()
    const { playEpisode } = usePlayback()
    const position = useAudioPlayer((state) => Math.floor(state.metadata?.currentTime ?? 0))
    const [note, setNote] = useState('')

    const params = { params: { path: { id: podcastEpisode.id } } }
    const bookmarks = $api.useQuery('get', BOOKMARKS, params)
    const reload = () => queryClient.invalidateQueries({ queryKey: getKey(BOOKMARKS) })
    const add = $api.useMutation('post', BOOKMARKS, {
        onSuccess: () => {
            setNote('')
            return reload()
        },
        onError: () => enqueueSnackbar(t('bookmark-save-failed'), { variant: 'error' }),
    })
    const remove = $api.useMutation('delete', '/api/v1/bookmarks/{id}', {
        onSuccess: reload,
        onError: () => enqueueSnackbar(t('bookmark-delete-failed'), { variant: 'error' }),
    })

    const submit = (event: FormEvent) => {
        event.preventDefault()
        add.mutate({ ...params, body: { position, note } })
    }

    return (
        <div className="flex max-w-prose flex-col gap-5">
            <form className="flex flex-wrap gap-2.5" onSubmit={submit}>
                <CustomInput
                    className="min-w-40 flex-1"
                    aria-label={t('bookmark-note')}
                    placeholder={t('bookmark-note')}
                    maxLength={MAX_NOTE_LENGTH}
                    value={note}
                    onChange={(event) => setNote(event.target.value)}
                />
                <CustomButtonSecondary type="submit" disabled={add.isPending}>
                    <Bookmark size={16} aria-hidden="true" />
                    {t('bookmark-add', { time: timeOf(position) })}
                </CustomButtonSecondary>
            </form>

            {bookmarks.data?.length === 0 && <p className="text-muted-foreground">{t('bookmarks-empty')}</p>}
            <ul className="flex flex-col">
                {bookmarks.data?.map((bookmark) => {
                    const time = timeOf(bookmark.position)
                    return (
                        <li key={bookmark.id} className="flex items-center gap-2 border-b border-border">
                            <button
                                type="button"
                                aria-label={[t('bookmark-play', { time }), bookmark.note].filter(Boolean).join(': ')}
                                className="flex min-w-0 flex-1 cursor-pointer gap-3 rounded-sm py-3 text-left text-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                                onClick={() =>
                                    void playEpisode(
                                        { podcastEpisode, podcastHistoryItem: null },
                                        { seconds: bookmark.position },
                                    )
                                }
                            >
                                <span className="w-14 shrink-0 text-right font-medium tabular-nums text-primary">
                                    {time}
                                </span>
                                <span className="min-w-0 break-words text-foreground [overflow-wrap:anywhere]">
                                    {bookmark.note}
                                </span>
                            </button>
                            <IconButton
                                label={t('bookmark-delete', { time })}
                                className="grid h-9 w-9 place-items-center rounded-lg text-muted-foreground transition-colors hover:bg-accent hover:text-foreground"
                                disabled={remove.isPending}
                                onClick={() => remove.mutate({ params: { path: { id: bookmark.id } } })}
                            >
                                <Trash2 size={16} aria-hidden="true" />
                            </IconButton>
                        </li>
                    )
                })}
            </ul>
        </div>
    )
}
