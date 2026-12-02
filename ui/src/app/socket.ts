import { type QueryClient, useQueryClient } from '@tanstack/react-query'
import { t } from 'i18next'
import { useEffect } from 'react'
import type { Socket } from 'socket.io-client'
import { patchEpisode, updateEpisode } from '@/features/episodes/api'
import { INBOX_COUNT_KEY } from '@/features/episodes/useTriage'
import useCast from '@/features/player/CastSlice'
import { addCachedPodcast } from '@/features/podcasts/api'
import useOpmlImport from '@/features/podcasts/opmlImportSlice'
import { decodeHTMLEntities } from '@/lib/decodeHtml'
import { enqueueSnackbar } from '@/lib/toast'
import type { components } from '../../schema'

/** Keeps the caches and stores in step with what the server announces. */
export const registerHandlers = (socket: Socket, queryClient: QueryClient) => {
    socket.on('offlineAvailable', (data: { podcast_episode: components['schemas']['PodcastEpisodeDto'] }) => {
        if (!data) {
            return
        }
        enqueueSnackbar(t('new-podcast-episode-added', { name: decodeHTMLEntities(data.podcast_episode.name) }), {
            variant: 'success',
        })
        const { status, url, local_url, image_url, local_image_url } = { ...data.podcast_episode, status: true }
        updateEpisode(
            queryClient,
            data.podcast_episode.episode_id,
            patchEpisode({ status, url, local_url, image_url, local_image_url }),
        )
    })

    socket.on('opmlError', (data) => {
        useOpmlImport.getState().recordFailed(data.message)
    })

    socket.on('refreshedPodcast', (data) => {
        const podcast = data.podcast
        enqueueSnackbar(t('podcast-refreshed', { name: decodeHTMLEntities(podcast.name) }), { variant: 'success' })
    })

    socket.on('addedEpisodes', (data) => {
        enqueueSnackbar(t('new-podcast-episode-added', { name: decodeHTMLEntities(data.podcast.name) }), {
            variant: 'success',
        })
        // New episodes land in the inbox.
        void queryClient.invalidateQueries({ queryKey: INBOX_COUNT_KEY })
    })

    socket.on('transcriptionStatus', (data: { episode_id: string; status: string; error?: string | null }) => {
        if (!data?.episode_id) {
            return
        }
        // Refresh the affected episode's transcript queries so status badges
        // and the player's transcript tab pick up the new state.
        queryClient.invalidateQueries({
            predicate: (query) => {
                const [method, path, init] = query.queryKey
                if (method !== 'get') {
                    return false
                }
                if (
                    path !== '/api/v1/podcasts/episodes/{id}/transcripts' &&
                    path !== '/api/v1/podcasts/episodes/{id}/transcript'
                ) {
                    return false
                }
                return (
                    (init as { params?: { path?: { id?: string } } } | undefined)?.params?.path?.id === data.episode_id
                )
            },
        })
        if (data.status === 'failed' && data.error) {
            enqueueSnackbar(t('transcription-failed'), { variant: 'error' })
        }
    })

    socket.on('addedPodcast', (data) => {
        const podcast = data.podcast

        addCachedPodcast(queryClient, podcast)
        enqueueSnackbar(t('new-podcast-added', { name: decodeHTMLEntities(podcast.name) }), { variant: 'success' })
    })

    socket.on('deletedPodcastEpisodeLocally', (data) => {
        enqueueSnackbar(t('podcast-episode-deleted', { name: decodeHTMLEntities(data.podcast_episode.name) }), {
            variant: 'success',
        })
        updateEpisode(
            queryClient,
            data.podcast_episode.episode_id,
            patchEpisode({ ...data.podcast_episode, status: false }),
        )
    })

    socket.on('opmlAdded', () => {
        useOpmlImport.getState().recordAdded()
    })

    socket.on(
        'cast:status',
        (data: {
            status: {
                session_id: string
                state: components['schemas']['CastStateDto']
                position_secs: number
                volume: number
                at: string
            }
        }) => {
            if (!data?.status) return
            useCast.getState().updateStatus(data.status.session_id, {
                state: data.status.state,
                positionSecs: data.status.position_secs,
                volume: data.status.volume,
            })
        },
    )

    socket.on(
        'cast:ended',
        (data: { session_id: string; reason: 'stopped' | 'finished' | 'device_gone' | 'error' }) => {
            if (!data?.session_id) return
            const active = useCast.getState().activeSession
            if (active && active.sessionId === data.session_id) {
                const reasonKey = `cast-ended-${data.reason}`
                enqueueSnackbar(t(reasonKey, { defaultValue: t('cast-ended') }), { variant: 'info' })
            }
            useCast.getState().clearIfMatches(data.session_id)
        },
    )
}

/**
 * The server's live events (downloads, new podcasts, cast status, ...) for
 * the signed-in user. Connects while mounted with an API key.
 */
export const useServerEvents = (apiKey: string | undefined) => {
    const queryClient = useQueryClient()

    useEffect(() => {
        if (apiKey === undefined) {
            return
        }
        let socket: Socket | undefined
        let disposed = false
        // socket.io is only needed once signed in: keep it out of the first load.
        void import('socket.io-client').then(({ io }) => {
            if (disposed) return
            socket = io('/main', { query: { apiKey } })
            registerHandlers(socket, queryClient)
        })
        return () => {
            disposed = true
            socket?.disconnect()
        }
    }, [apiKey, queryClient])
}
