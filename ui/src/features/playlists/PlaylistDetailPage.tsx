import { Ellipsis, ListMusic, Pencil, Play, RotateCcw, Shuffle, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Link, useNavigate } from 'react-router-dom'
import { ConfirmModal } from '@/components/ConfirmModal'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { CustomDropdownMenu } from '@/components/CustomDropdownMenu'
import { EmptyState } from '@/components/EmptyState'
import { Heading2 } from '@/components/Heading2'
import { ListCard } from '@/components/Panel'
import type { EpisodeDto } from '@/features/episodes/api'
import { EpisodeRow } from '@/features/episodes/episode-row/EpisodeRow'
import { listenedFraction } from '@/features/episodes/progress'
import { usePlayback } from '@/features/player/usePlayback'
import { PodcastInfoModal } from '@/features/podcasts/PodcastInfoModal'
import { useRequiredParam } from '@/hooks/useRequiredParam'
import { $api } from '@/lib/http'
import { PlaylistCover } from './PlaylistCover'
import { PlaylistEditorDialog, usePlaylistEditor } from './PlaylistEditorDialog'
import { formatDuration, playlistSummary, remainingSeconds, shuffled, totalSeconds } from './playlistStats'
import { SmartBadge } from './SmartRulesEditor'
import { useDeletePlaylist } from './usePlaylistMutations'

/** A playlist: cover, how long it runs and how much is left, play/shuffle, and its episodes in order. */
export const PlaylistDetailPage = () => {
    const { t } = useTranslation()
    const navigate = useNavigate()
    const playlistId = useRequiredParam('id')
    const { playList } = usePlayback()
    const editor = usePlaylistEditor()
    const deletePlaylist = useDeletePlaylist()
    const [infoEpisode, setInfoEpisode] = useState<EpisodeDto>()
    const [confirmDelete, setConfirmDelete] = useState(false)
    const playlist = $api.useQuery('get', '/api/v1/playlist/{playlist_id}', {
        params: { path: { playlist_id: playlistId } },
    }).data

    if (!playlist) {
        return null
    }

    const { items } = playlist
    const total = totalSeconds(items)
    const remaining = remainingSeconds(items)
    const finished = items.filter((item) => listenedFraction(item.podcastHistoryItem) >= 0.98).length
    const progress = total > 0 ? Math.round((1 - remaining / total) * 100) : 0

    return (
        <div>
            <PodcastInfoModal
                open={infoEpisode !== undefined}
                onOpenChange={(open) => !open && setInfoEpisode(undefined)}
                episode={infoEpisode}
            />
            <PlaylistEditorDialog {...editor.dialog} />
            <ConfirmModal
                open={confirmDelete}
                onOpenChange={setConfirmDelete}
                headerText={t('playlist-delete-title', { name: playlist.name })}
                bodyText={t('playlist-delete-body')}
                acceptText={t('delete')}
                rejectText={t('cancel')}
                onAccept={() => deletePlaylist.mutate(playlist.id, { onSuccess: () => navigate('/home/playlist') })}
            />

            <section className="mb-8 flex flex-wrap items-end gap-7">
                <PlaylistCover items={items} className="h-32 w-32 flex-none sm:h-42 sm:w-42" />
                <div className="flex min-w-70 flex-1 flex-col gap-2.5">
                    <span className="text-[0.8125rem] text-muted-foreground">
                        <Link to="/home/playlist" className="underline underline-offset-2 hover:text-foreground">
                            {t('playlists')}
                        </Link>
                    </span>
                    <h1 className="font-heading text-3xl font-bold leading-[1.1] tracking-[-0.02em] text-foreground sm:text-4xl">
                        {playlist.name}
                    </h1>
                    {playlist.rules && <SmartBadge rules={playlist.rules} />}
                    {items.length > 0 && (
                        <div className="flex max-w-155 flex-col gap-2 text-[0.9375rem] text-muted-foreground">
                            <span>
                                {[
                                    playlistSummary(t, items),
                                    remaining > 0 && remaining < total
                                        ? t('time-left', { time: formatDuration(t, remaining) })
                                        : null,
                                    finished > 0 ? t('playlist-finished-count', { count: finished }) : null,
                                ]
                                    .filter(Boolean)
                                    .join(' · ')}
                            </span>
                            {progress > 0 && (
                                <span
                                    className="block h-1 w-60 max-w-full rounded-full bg-border"
                                    role="progressbar"
                                    aria-label={t('listening-progress')}
                                    aria-valuenow={progress}
                                    aria-valuemin={0}
                                    aria-valuemax={100}
                                >
                                    <span
                                        className="block h-1 rounded-full bg-primary"
                                        style={{ width: `${progress}%` }}
                                    />
                                </span>
                            )}
                        </div>
                    )}

                    <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
                        <CustomButtonPrimary disabled={items.length === 0} onClick={() => void playList(items, 0)}>
                            <Play size={14} fill="currentColor" aria-hidden="true" />
                            {t(progress > 0 ? 'continue-listening' : 'play-all')}
                        </CustomButtonPrimary>
                        <CustomButtonSecondary
                            disabled={items.length < 2}
                            onClick={() => void playList(shuffled(items), 0)}
                        >
                            <Shuffle size={16} aria-hidden="true" />
                            {t('shuffle-play')}
                        </CustomButtonSecondary>
                        <CustomButtonSecondary onClick={() => void editor.openEdit(playlist.id)}>
                            <Pencil size={16} aria-hidden="true" />
                            {t('edit')}
                        </CustomButtonSecondary>
                        <CustomDropdownMenu
                            label={t('more-actions')}
                            menuItems={[
                                {
                                    icon: <RotateCcw size={16} aria-hidden="true" />,
                                    translationKey: 'playlist-play-from-start',
                                    onClick: () => void playList(items, 0, 'start'),
                                },
                                {
                                    icon: <Trash2 size={16} aria-hidden="true" />,
                                    translationKey: 'delete',
                                    onClick: () => setConfirmDelete(true),
                                },
                            ]}
                            trigger={
                                <span className="grid h-10 w-10 place-items-center rounded-lg border border-input bg-card text-foreground transition-colors hover:bg-accent">
                                    <Ellipsis size={16} aria-hidden="true" />
                                </span>
                            }
                        />
                    </div>
                </div>
            </section>

            {items.length === 0 ? (
                <EmptyState
                    icon={<ListMusic size={22} aria-hidden="true" />}
                    title={t(playlist.rules ? 'smart-preview-empty' : 'playlist-empty-title')}
                    description={t(playlist.rules ? 'playlist-smart-hint' : 'playlist-draft-hint')}
                    action={
                        <CustomButtonSecondary onClick={() => void editor.openEdit(playlist.id)}>
                            {t(playlist.rules ? 'playlist-edit-rules' : 'playlist-add-episodes')}
                        </CustomButtonSecondary>
                    }
                />
            ) : (
                <>
                    <Heading2 className="mb-3">{t('episodes')}</Heading2>
                    <ListCard>
                        {items.map((episode, index) => (
                            <EpisodeRow
                                // biome-ignore lint/suspicious/noArrayIndexKey: an episode can be in a playlist twice
                                key={`${episode.podcastEpisode.id}-${index}`}
                                episode={episode}
                                list={items}
                                index={index}
                                onShowInfo={setInfoEpisode}
                                showCover
                            />
                        ))}
                    </ListCard>
                </>
            )}
        </div>
    )
}
