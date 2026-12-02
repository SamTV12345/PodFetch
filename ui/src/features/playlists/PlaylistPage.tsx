import { useQueryClient } from '@tanstack/react-query'
import { Plus } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { $api } from '@/lib/http'
import type { components } from '../../../schema'
import { PlaylistCard } from './PlaylistCard'
import { PlaylistEditorDialog } from './PlaylistEditorDialog'
import { useDeletePlaylist } from './usePlaylistMutations'

type EditorState = { open: false } | { open: true; playlist?: components['schemas']['PlaylistDto'] }

export const PlaylistPage = () => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()
    const [editor, setEditor] = useState<EditorState>({ open: false })
    const playlistsQuery = $api.useQuery('get', '/api/v1/playlist')
    const playlists = playlistsQuery.data ?? []
    const deletePlaylist = useDeletePlaylist()

    const openCreate = () => setEditor({ open: true })
    const openEdit = async (playlistId: string) => {
        // The list holds the playlists' items too, but the detail is the source of truth for editing.
        const playlist = await queryClient.fetchQuery(
            $api.queryOptions('get', '/api/v1/playlist/{playlist_id}', {
                params: { path: { playlist_id: playlistId } },
            }),
        )
        setEditor({ open: true, playlist })
    }

    return (
        <div>
            <PlaylistEditorDialog
                open={editor.open}
                onOpenChange={(open) => setEditor(open ? editor : { open: false })}
                playlist={editor.open ? editor.playlist : undefined}
            />

            <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h2 className="text-xl font-semibold text-foreground">{t('playlists')}</h2>
                    <div className="text-sm text-muted-foreground">{t('playlist-page-description')}</div>
                </div>
                <CustomButtonPrimary className="flex items-center" onClick={openCreate}>
                    <Plus size={16} className="mr-1" aria-hidden="true" />
                    {t('add-new')}
                </CustomButtonPrimary>
            </div>

            {playlistsQuery.isLoading && (
                <div className="rounded-xl border border-border p-6 text-muted-foreground">
                    {t('loading-playlists')}
                </div>
            )}

            {playlistsQuery.isSuccess && playlists.length === 0 && (
                <div className="rounded-xl border border-dashed border-border p-8 text-center">
                    <div className="text-muted-foreground">{t('no-playlists-yet')}</div>
                    <CustomButtonSecondary className="mt-4" onClick={openCreate}>
                        {t('create-playlist')}
                    </CustomButtonSecondary>
                </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
                {playlists.map((playlist) => (
                    <PlaylistCard
                        key={playlist.id}
                        playlist={playlist}
                        onEdit={() => void openEdit(playlist.id)}
                        onDelete={() => deletePlaylist.mutate(playlist.id)}
                    />
                ))}
            </div>
        </div>
    )
}
