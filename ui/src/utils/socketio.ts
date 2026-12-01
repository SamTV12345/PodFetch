import io, {type Socket} from "socket.io-client";
import useOpmlImport from "../store/opmlImportSlice";
import useCommon from "../store/CommonSlice";
import useCast from "../store/CastSlice";
import type {components} from "../../schema";
import {decodeHTMLEntities} from "./decodingUtilities";
import {enqueueSnackbar} from "@/utils/toast";
import {t} from "i18next";
import {QueryClient} from "@tanstack/react-query";
import {patchEpisode, updateCachedEpisode} from "../api/episodes";
import {addCachedPodcast} from "../api/podcasts";

const queryClient = new QueryClient({
    defaultOptions: {
        queries: {
            retry: false,
        },
    },
})
let socket: Socket | null = null

export function connectSocket(apiKey: string) {
    if (socket) {
        return
    }

    socket = io('/main', {
        query: { apiKey }
    })

    socket.on('offlineAvailable', (data: {
        podcast_episode: components['schemas']['PodcastEpisodeDto']
    }) => {
        if (!data) {
            return
        }
        enqueueSnackbar(t('new-podcast-episode-added', {name: decodeHTMLEntities(data.podcast_episode.name)}), {variant: 'success'})
        const {status, url, local_url, image_url, local_image_url} = {...data.podcast_episode, status: true}
        updateCachedEpisode(queryClient, data.podcast_episode.episode_id,
            patchEpisode({status, url, local_url, image_url, local_image_url}))
    })

    socket.on('opmlError', (data) => {
        useOpmlImport.getState().setProgress([...useOpmlImport.getState().progress, false])
        useOpmlImport.getState().setMessages([...useOpmlImport.getState().messages, data.message])
    })

    socket.on('refreshedPodcast', (data) => {
        const podcast = data.podcast
        enqueueSnackbar(t('podcast-refreshed', {name: decodeHTMLEntities(podcast.name)}), {variant: 'success'})
    })

    socket.on('addedEpisodes', (data) => {
        enqueueSnackbar(t('new-podcast-episode-added', {name: decodeHTMLEntities(data.podcast.name)}), {variant: 'success'})
    })

    socket.on('transcriptionStatus', (data: { episode_id: string, status: string, error?: string | null }) => {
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
                if (path !== '/api/v1/podcasts/episodes/{id}/transcripts' && path !== '/api/v1/podcasts/episodes/{id}/transcript') {
                    return false
                }
                return (init as { params?: { path?: { id?: string } } } | undefined)?.params?.path?.id === data.episode_id
            }
        })
        if (data.status === 'failed' && data.error) {
            enqueueSnackbar(t('transcription-failed'), {variant: 'error'})
        }
    })

    socket.on('addedPodcast', (data) => {
        const podcast = data.podcast

        addCachedPodcast(queryClient, podcast)
        enqueueSnackbar(t('new-podcast-added', {name: decodeHTMLEntities(podcast.name)}), {variant: 'success'})
    })

    socket.on('deletedPodcastEpisodeLocally', (data) => {
        const updatedPodcastEpisodes = useCommon.getState().selectedEpisodes.map(e => {
            if (e.podcastEpisode.episode_id === data.podcast_episode.episode_id) {
                const clonedPodcast = Object.assign({}, data.podcast_episode)
                clonedPodcast.status = false
                return {
                    podcastEpisode: clonedPodcast
                }
            }
            return e
        })

        enqueueSnackbar(t('podcast-episode-deleted', {name: decodeHTMLEntities(data.podcast_episode.name)}), {variant: 'success'})
        useCommon.getState().setSelectedEpisodes(updatedPodcastEpisodes)
        updateCachedEpisode(queryClient, data.podcast_episode.episode_id, patchEpisode({...data.podcast_episode, status: false}))
    })

    socket.on('opmlAdded', () => {
        useOpmlImport.getState().setProgress([...useOpmlImport.getState().progress, true])
    })

    socket.on('cast:status', (data: {
        status: {
            session_id: string,
            state: components['schemas']['CastStateDto'],
            position_secs: number,
            volume: number,
            at: string,
        }
    }) => {
        if (!data?.status) return
        useCast.getState().updateStatus(data.status.session_id, {
            state: data.status.state,
            positionSecs: data.status.position_secs,
            volume: data.status.volume,
        })
    })

    socket.on('cast:ended', (data: {
        session_id: string,
        reason: 'stopped' | 'finished' | 'device_gone' | 'error',
    }) => {
        if (!data?.session_id) return
        const active = useCast.getState().activeSession
        if (active && active.sessionId === data.session_id) {
            const reasonKey = `cast-ended-${data.reason}`
            enqueueSnackbar(t(reasonKey, { defaultValue: t('cast-ended') }), { variant: 'info' })
        }
        useCast.getState().clearIfMatches(data.session_id)
    })
}

export {queryClient}
