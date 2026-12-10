import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { APIError } from '@/lib/errors'
import { client } from '@/lib/http'
import { getKey } from '@/lib/queryKeys'
import { enqueueSnackbar } from '@/lib/toast'
import type { components } from '../../../schema'

export type PlaylistEpisode = components['schemas']['PodcastEpisodeWithHistory']

export type PlaylistDraft = {
    name: string
    items: PlaylistEpisode[]
    /** Set for a smart playlist, which picks its episodes by these rules. */
    rules?: components['schemas']['SmartPlaylistRules'] | null
}

const useInvalidatePlaylists = () => {
    const queryClient = useQueryClient()
    return () =>
        Promise.all([
            queryClient.invalidateQueries({ queryKey: getKey('/api/v1/playlist') }),
            queryClient.invalidateQueries({ queryKey: getKey('/api/v1/playlist/{playlist_id}') }),
        ])
}

/** The API middleware already toasts errors the API answered with; this covers everything else. */
const toastUnexpectedError = (error: unknown, message: string) => {
    if (!(error instanceof APIError)) {
        enqueueSnackbar(message, { variant: 'error' })
    }
}

/** Creates a playlist, or updates the one with `playlistId`. */
export const useSavePlaylist = (playlistId: string | undefined) => {
    const { t } = useTranslation()
    const invalidatePlaylists = useInvalidatePlaylists()

    return useMutation({
        mutationFn: async ({ name, items, rules }: PlaylistDraft) => {
            const body = rules
                ? { name: name.trim(), items: [], rules }
                : { name: name.trim(), items: items.map((item) => ({ episode: item.podcastEpisode.id })) }
            const { data } = playlistId
                ? await client.PUT('/api/v1/playlist/{playlist_id}', {
                      params: { path: { playlist_id: playlistId } },
                      body,
                  })
                : await client.POST('/api/v1/playlist', { body })
            if (!data?.id) {
                throw new Error('Saving the playlist returned no playlist')
            }
            return data
        },
        onSuccess: async () => {
            await invalidatePlaylists()
            enqueueSnackbar(t(playlistId ? 'updated-playlist' : 'created-playlist'), { variant: 'success' })
        },
        onError: (error) => toastUnexpectedError(error, t('error-occured')),
    })
}

export const useDeletePlaylist = () => {
    const { t } = useTranslation()
    const invalidatePlaylists = useInvalidatePlaylists()

    return useMutation({
        mutationFn: async (playlistId: string) => {
            await client.DELETE('/api/v1/playlist/{playlist_id}', {
                params: { path: { playlist_id: playlistId } },
            })
        },
        onSuccess: async () => {
            await invalidatePlaylists()
            enqueueSnackbar(t('playlist-deleted'), { variant: 'success' })
        },
        onError: (error) => toastUnexpectedError(error, t('error-occured')),
    })
}
