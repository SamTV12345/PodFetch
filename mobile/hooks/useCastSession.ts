import { useMutation, useQuery } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Alert } from 'react-native'
import { $api } from '@/client'
import type { components } from '@/schema'
import { useStore } from '@/store/store'
import { castSessionRequest } from '@/utils/cast'
import { log } from '@/utils/log'

type ControlBody = components['schemas']['CastControlRequest']
type CastDevice = components['schemas']['CastDeviceResponse']

/**
 * Polls the active cast session every 2 seconds and keeps its status in the
 * store; ends the session when the device stopped or the server forgot it.
 * Socket.io is not wired up in the mobile app, so polling is used for v1.
 */
export const useCastSessionPolling = () => {
    const sessionId = useStore((s) => s.castSession?.session_id)
    const options = $api.queryOptions('get', '/api/v1/cast/sessions/{session_id}', {
        params: { path: { session_id: sessionId ?? '' } },
    })

    useQuery({
        ...options,
        queryFn: (context) =>
            Promise.resolve(options.queryFn(context)).then(
                (status) => {
                    const { setCastStatus, clearCastSession } = useStore.getState()
                    setCastStatus(status)
                    if (status.state === 'stopped') clearCastSession()
                    return status
                },
                (error: unknown) => {
                    // Most likely the session no longer exists on the server.
                    useStore.getState().clearCastSession()
                    throw error
                },
            ),
        enabled: Boolean(sessionId),
        refetchInterval: 2000,
        refetchIntervalInBackground: false,
    })
}

/** Hands the current episode to a cast device and stops the phone's player. */
export const useStartCasting = () => {
    const startSession = $api.useMutation('post', '/api/v1/cast/sessions')
    return useMutation({
        mutationFn: async (device: CastDevice) => {
            const { podcastEpisodeRecord, serverUrl, authType, userApiKey } = useStore.getState()
            if (!podcastEpisodeRecord || !serverUrl) throw new Error('Nothing to cast')
            const apiKey = authType === 'basic' ? userApiKey : null
            const body = castSessionRequest(podcastEpisodeRecord.podcastEpisode, device, serverUrl, apiKey)
            return startSession.mutateAsync({ body })
        },
        onSuccess: (session, device) => {
            const { stopAndClearPlayer, setCastSession } = useStore.getState()
            stopAndClearPlayer()
            setCastSession(session, device.name)
        },
    })
}

export const useCastControls = () => {
    const { t } = useTranslation()
    const castSession = useStore((s) => s.castSession)
    const clearCastSession = useStore((s) => s.clearCastSession)
    const controlMutation = $api.useMutation('post', '/api/v1/cast/sessions/{session_id}/control')

    const sendCommand = async (cmd: ControlBody): Promise<boolean> => {
        if (!castSession) return false
        try {
            await controlMutation.mutateAsync({
                params: { path: { session_id: castSession.session_id } },
                body: cmd,
            })
            return true
        } catch (err) {
            log.warn('Cast control failed:', err)
            Alert.alert(
                t('cast-control-unavailable-title', { defaultValue: 'Action not available' }),
                t('cast-control-unavailable-message', {
                    defaultValue: 'The agent does not support this command yet.',
                }),
            )
            return false
        }
    }

    const stopCasting = async () => {
        if (!castSession) return
        await sendCommand({ cmd: 'stop' })
        clearCastSession()
    }

    return {
        sendCommand,
        stopCasting,
        isPending: controlMutation.isPending,
    }
}
