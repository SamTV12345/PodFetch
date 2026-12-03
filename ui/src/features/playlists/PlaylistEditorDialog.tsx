import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Dialog, DialogContent } from '@/components/ui/dialog'
import { $api } from '@/lib/http'
import type { components } from '../../../schema'
import { PlaylistEditor } from './PlaylistEditor'

type Playlist = components['schemas']['PlaylistDto']
type EditorState = { open: false } | { open: true; playlist?: Playlist }

type PlaylistEditorDialogProps = {
    open: boolean
    onOpenChange: (open: boolean) => void
    /** The playlist to edit; leave it out to create one. */
    playlist?: Playlist
}

export const PlaylistEditorDialog = ({ open, onOpenChange, playlist }: PlaylistEditorDialogProps) => (
    <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="flex max-h-[92vh] w-full max-w-5xl flex-col overflow-hidden sm:max-w-5xl">
            {/* Mounted per opening: every opening starts from the playlist as saved. */}
            <PlaylistEditor key={playlist?.id ?? 'new'} playlist={playlist} onDone={() => onOpenChange(false)} />
        </DialogContent>
    </Dialog>
)

/** Opens the editor for a new playlist or, freshly loaded, for an existing one. */
export const usePlaylistEditor = () => {
    const queryClient = useQueryClient()
    const [state, setState] = useState<EditorState>({ open: false })

    const openEdit = async (playlistId: string) => {
        // The detail is the source of truth for editing.
        const playlist = await queryClient.fetchQuery(
            $api.queryOptions('get', '/api/v1/playlist/{playlist_id}', {
                params: { path: { playlist_id: playlistId } },
            }),
        )
        setState({ open: true, playlist })
    }

    return {
        openCreate: () => setState({ open: true }),
        openEdit,
        dialog: {
            open: state.open,
            onOpenChange: (open: boolean) => setState(open ? state : { open: false }),
            playlist: state.open ? state.playlist : undefined,
        },
    }
}
