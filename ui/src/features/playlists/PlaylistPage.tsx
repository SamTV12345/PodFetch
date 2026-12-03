import { ListMusic, Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ConfirmModal } from '@/components/ConfirmModal'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { EmptyState } from '@/components/EmptyState'
import { PageHeader } from '@/components/PageHeader'
import { LoadingPodcastCard } from '@/components/ui/LoadingPodcastCard'
import { $api } from '@/lib/http'
import { placeholderKeys } from '@/lib/placeholderKeys'
import type { components } from '../../../schema'
import { PlaylistCard } from './PlaylistCard'
import { PlaylistEditorDialog, usePlaylistEditor } from './PlaylistEditorDialog'
import { useDeletePlaylist } from './usePlaylistMutations'

type Playlist = components['schemas']['PlaylistDto']

export const PlaylistPage = () => {
    const { t } = useTranslation()
    const editor = usePlaylistEditor()
    const [toDelete, setToDelete] = useState<Playlist>()
    const playlistsQuery = $api.useQuery('get', '/api/v1/playlist')
    const playlists = playlistsQuery.data ?? []
    const deletePlaylist = useDeletePlaylist()

    return (
        <div>
            <PlaylistEditorDialog {...editor.dialog} />
            <ConfirmModal
                open={toDelete !== undefined}
                onOpenChange={(open) => !open && setToDelete(undefined)}
                headerText={t('playlist-delete-title', { name: toDelete?.name ?? '' })}
                bodyText={t('playlist-delete-body')}
                acceptText={t('delete')}
                rejectText={t('cancel')}
                onAccept={() => {
                    if (toDelete) deletePlaylist.mutate(toDelete.id)
                    setToDelete(undefined)
                }}
            />

            <PageHeader
                title={t('playlists')}
                description={t('playlist-page-description')}
                actions={
                    playlists.length > 0 && (
                        <CustomButtonPrimary onClick={editor.openCreate}>
                            <Plus size={16} aria-hidden="true" />
                            {t('playlist-new')}
                        </CustomButtonPrimary>
                    )
                }
            />

            {playlistsQuery.isSuccess && playlists.length === 0 ? (
                <EmptyState
                    icon={<ListMusic size={22} aria-hidden="true" />}
                    title={t('no-playlists-yet')}
                    description={t('playlist-empty-page')}
                    action={
                        <CustomButtonPrimary onClick={editor.openCreate}>
                            <Plus size={16} aria-hidden="true" />
                            {t('create-playlist')}
                        </CustomButtonPrimary>
                    }
                />
            ) : (
                <div className="grid grid-cols-2 gap-x-4.5 gap-y-8 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                    {playlistsQuery.isPending
                        ? placeholderKeys(4).map((key) => <LoadingPodcastCard key={key} />)
                        : playlists.map((playlist) => (
                              <PlaylistCard
                                  key={playlist.id}
                                  playlist={playlist}
                                  onEdit={() => void editor.openEdit(playlist.id)}
                                  onDelete={() => setToDelete(playlist)}
                              />
                          ))}
                </div>
            )}
        </div>
    )
}
