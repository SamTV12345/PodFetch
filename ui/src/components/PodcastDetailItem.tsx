import {type FC, Fragment, useMemo} from 'react'
import {useTranslation} from 'react-i18next'
import {useSnackbar} from '@/utils/toast'
import {formatTime, } from '../utils/Utilities'
import { Captions, Check, CirclePlay, CloudDownload, Heart } from 'lucide-react'
import { getConfigFromHtmlFile } from '../utils/config'
import useCommon from "../store/CommonSlice";
import type {components} from "../../schema";
import {$api} from "../utils/http";
import {useQueryClient} from "@tanstack/react-query";
import useAudioPlayer from "../store/AudioPlayerSlice";
import {startAudioPlayer} from "../utils/audioPlayer";
import {patchEpisode, updateCachedEpisode, waitForDownload, withPlayedHistory} from "../api/episodes";
import {usePlaybackLogger} from "../hooks/usePlaybackLogger";
import { SafeHtml } from './SafeHtml'

type PodcastDetailItemProps = {
    episode: components["schemas"]["PodcastEpisodeWithHistory"],
    currentEpisodes: components["schemas"]["PodcastEpisodeWithHistory"][],
    index: number,
    onShowInfo?: (episode: components["schemas"]["PodcastEpisodeDto"]) => void
}

export const PodcastDetailItem: FC<PodcastDetailItemProps> = ({ episode, index, currentEpisodes, onShowInfo}) => {
    const { enqueueSnackbar } = useSnackbar()
    const { t } =  useTranslation()
    const selectedEpisodes = useCommon(state => state.selectedEpisodes)
    const percentagePlayed = useMemo(()=>{
        if(!episode.podcastHistoryItem){
            return -1
        }
        return Math.round(episode.podcastHistoryItem.position!*100/episode.podcastEpisode.total_time)
    }, [episode.podcastHistoryItem?.position])
    const setEpisodeDownloaded = useCommon(state => state.setEpisodeDownloaded)
    const setSelectedEpisodes = useCommon(state => state.setSelectedEpisodes)
    const setSelectedEpisode = useAudioPlayer(state => state.setCurrentPodcastEpisode)
    const setMetadata = useAudioPlayer(state => state.setMetadata)
    const queryClient = useQueryClient()
    const logCurrentPlaybackTime = usePlaybackLogger()
    const downloadEpisodeMutation = $api.useMutation('put', '/api/v1/podcasts/{id}/episodes/download')
    const favorEpisodeMutation = $api.useMutation('put', '/api/v1/podcasts/{id}/episodes/favor')
    const transcriptionEnabled = getConfigFromHtmlFile()?.transcriptionEnabled ?? false
    const transcribeEpisodeMutation = $api.useMutation('post', '/api/v1/podcasts/episodes/{id}/transcribe')
    const transcriptsQuery = $api.useQuery('get', '/api/v1/podcasts/episodes/{id}/transcripts', {
        params: { path: { id: episode.podcastEpisode.id } }
    }, {
        enabled: transcriptionEnabled && episode.podcastEpisode.status
    })
    const generatedTranscript = transcriptsQuery.data?.find(transcript => transcript.source === 'generated')
    const transcriptionStatus = useMemo(() => {
        if (!generatedTranscript) {
            return undefined
        }
        if (generatedTranscript.error || generatedTranscript.status === 'failed') {
            return { key: 'transcription-failed', tooltip: generatedTranscript.error ?? undefined, done: false }
        }
        if (generatedTranscript.status === 'parsed') {
            return { key: 'transcript', tooltip: undefined, done: true }
        }
        return { key: 'transcription-pending', tooltip: undefined, done: false }
    }, [generatedTranscript])

    const playedTime = useMemo(()=>{
        if(percentagePlayed === -1){
            return t('not-yet-played')
        }
        return t('podcast-episode-played',{
            percentage: percentagePlayed+"%"
        })
    },[percentagePlayed])

    return (
        <Fragment key={'episode_' + episode.podcastEpisode.id}>
            <div id={'episode_' + episode.podcastEpisode.id} className="
                grid
                grid-cols-[1fr_auto] grid-rows-[auto_auto_auto]
                xs:grid-cols-[auto_1fr_auto]
                gap-x-4 gap-y-0 xs:gap-y-2
                items-center group cursor-pointer mb-12
            ">
                {/* Thumbnail */}
                <img src={episode.podcastEpisode.local_image_url} alt={episode.podcastEpisode.name} className="
                    hidden xs:block
                    col-start-1 col-end-2 row-start-1 row-end-4
                    self-center rounded-lg w-32 transition-shadow group-hover:shadow-[0_4px_32px_rgba(0,0,0,0.3)]
                "/>

                {/* Date and download icon */}
                <div className="
                    col-start-1 col-end-3 row-start-1-row-end-2
                    xs:col-start-2 xs:col-end-3
                    self-center
                    grid grid-cols-[7rem_1fr_3fr] gap-x-4 items-center
                ">
                    <span className="text-sm ui-text-muted">{formatTime(episode.podcastEpisode.date_of_recording)}</span>
                    <span className="text-sm ui-text-muted">{playedTime}</span>

                    <span className="flex gap-5">
                    <CloudDownload
                        size={20}
                        aria-label={t('download-to-server') as string}
                        fill={episode.podcastEpisode.status ? 'currentColor' : 'transparent'}
                        className={`ui-icon ${episode.podcastEpisode.status ? 'cursor-auto' : 'cursor-pointer hover:ui-icon-hover'}`}
                        onClick={(e) => {
                            e.stopPropagation()
                            if (episode.podcastEpisode.status) {
                                return
                            }
                            downloadEpisodeMutation.mutateAsync({
                                params: { path: { id: episode.podcastEpisode.episode_id } }
                            }).then(async () => {
                                // The request only queues the download.
                                enqueueSnackbar(t('episode-download-started'), { variant: "info" })
                                const episodeId = episode.podcastEpisode.episode_id
                                if (await waitForDownload(queryClient, episode.podcastEpisode.podcast_id, episodeId)) {
                                    setEpisodeDownloaded(episodeId)
                                    enqueueSnackbar(t('episode-downloaded-to-server'), { variant: "success" })
                                }
                            })
                        }}
                    />
                        {/* Check icon */}
                        <Check size={20} className="cursor-pointer ui-icon active:scale-95" onClick={(e)=>{
                            // Prevent icon click from triggering info modal
                            e.stopPropagation()
                            const totalTime = episode.podcastEpisode.total_time || 0
                            logCurrentPlaybackTime(episode.podcastEpisode.episode_id, totalTime)
                            const mappedEpisodes = selectedEpisodes.map(s =>
                                s.podcastEpisode.episode_id === episode.podcastEpisode.episode_id ? withPlayedHistory(s, totalTime) : s
                            )
                            setSelectedEpisodes(mappedEpisodes)
                            updateCachedEpisode(queryClient, episode.podcastEpisode.episode_id, e => withPlayedHistory(e, totalTime))
                        }} />
                        {transcriptionEnabled && episode.podcastEpisode.status && (
                            <Captions
                                size={20}
                                aria-label={t(transcriptionStatus?.key ?? 'transcribe') as string}
                                data-testid="transcribe-episode"
                                className={`${transcriptionStatus?.key === 'transcription-failed'
                                    ? 'text-red-500'
                                    : transcriptionStatus?.done
                                        ? 'ui-text-accent cursor-auto'
                                        : transcriptionStatus
                                            ? 'ui-icon animate-pulse cursor-auto'
                                            : 'cursor-pointer ui-icon hover:ui-icon-hover'}`}
                                onClick={(e) => {
                                    e.stopPropagation()
                                    // Done or already queued → nothing to enqueue; failed jobs may be retried.
                                    if (transcriptionStatus && transcriptionStatus.key !== 'transcription-failed') {
                                        return
                                    }
                                    transcribeEpisodeMutation.mutateAsync({
                                        params: { path: { id: episode.podcastEpisode.id } }
                                    }).then(() => {
                                        enqueueSnackbar(t('transcription-pending'), { variant: 'success' })
                                        transcriptsQuery.refetch()
                                    }).catch(() => {
                                        // Non-2xx responses (e.g. 409 while a job is already
                                        // running) are already toasted by the http middleware.
                                    })
                                }}
                            >
                                {transcriptionStatus?.tooltip && <title>{transcriptionStatus.tooltip}</title>}
                            </Captions>
                        )}
                        <Heart
                            size={20}
                            fill={episode.podcastEpisode.favored ? 'currentColor' : 'transparent'}
                            className="cursor-pointer ui-text"
                            onClick={async () => {
                                  await favorEpisodeMutation.mutateAsync({
                                      params: {
                                          path: {
                                                id: episode.podcastEpisode.id
                                          }
                                      },
                                      body: {
                                          favored: !episode.podcastEpisode.favored
                                      }
                                  })
                                  updateCachedEpisode(queryClient, episode.podcastEpisode.episode_id,
                                      patchEpisode({favored: !episode.podcastEpisode.favored}))
                              }}
                        />
                    </span>
                </div>

                {/* Title */}
                <span className="
                    col-start-1 col-end-2 row-start-2 row-end-3
                    xs:col-start-2 xs:col-end-3
                    font-bold leading-tight  ui-text transition-color group-hover:ui-text-hover
                "  onClick={() => {
                    onShowInfo?.(episode.podcastEpisode)
                }}>{episode.podcastEpisode.name}</span>

                {/* Description */}
                <SafeHtml className="
                    line-clamp-3
                    col-start-1 col-end-3 row-start-3 row-end-4
                    xs:col-start-2 xs:col-end-3
                    leading-[1.75] text-sm ui-text transition-color group-hover:ui-text-hover
                "  onClick={() => {
                    onShowInfo?.(episode.podcastEpisode)
                }} html={episode.podcastEpisode.description} />

                {/* Play button */}
                <CirclePlay
                    size={48}
                    strokeWidth={1.5}
                    className={`${percentagePlayed >=95  && episode.podcastEpisode.total_time > 0 && 'ui-text-muted'}
                    col-start-2 col-end-3 row-start-2 row-end-3
                    xs:col-start-3 xs:col-end-4 xs:row-start-1 xs:row-end-4
                    self-center cursor-pointer ui-text hover:ui-text-hover active:scale-90
                `} key={episode.podcastEpisode.episode_id + 'icon'} onClick={async (e) => {
                    // Prevent icon click from triggering info modal
                    e.stopPropagation()
                    setSelectedEpisodes(currentEpisodes)
                    setSelectedEpisode(index)
                    const selectedEpisode = currentEpisodes[index]
                    if (!selectedEpisode) {
                        return
                    }
                    const duration = selectedEpisode.podcastEpisode.total_time
                    const savedPosition = selectedEpisode.podcastHistoryItem?.position ?? 0
                    const isCompleted = duration > 0 && savedPosition >= duration * 0.98
                    const startPosition = isCompleted ? 0 : savedPosition

                    setMetadata({
                        currentTime: startPosition,
                        duration,
                        percentage: duration > 0 ? (startPosition / duration) * 100 : 0
                    })

                    await startAudioPlayer(selectedEpisode.podcastEpisode.local_url, startPosition)
                }} />
            </div>

        </Fragment>
    )
}
