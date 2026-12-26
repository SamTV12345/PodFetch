import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert } from 'react-native'
import { $api } from '@/client'
import type { components } from '@/schema'
import { useStore } from '@/store/store'
import { extendSelection, type Selection } from '@/utils/episodeContents'

type Line = components['schemas']['TranscriptSegmentDto']

const SPONSORBLOCK = '/api/v1/podcasts/episodes/{id}/sponsorblock'
/** Answers the app has a text for. */
const KNOWN_ERRORS = ['MARKED_AD_TOO_SHORT', 'MARKED_AD_TOO_LONG']

/** Marking ads in the transcript of an episode, like in the web player. */
export const useMarkedAds = (episodeId: string) => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()
    const authType = useStore((state) => state.authType)
    const role = useStore((state) => state.userProfile?.role)
    /** Not null while the user picks the lines of an ad. */
    const [selection, setSelection] = useState<Selection | 'empty' | null>(null)

    const params = { params: { path: { id: episodeId } } }
    const segments = $api.useQuery('get', SPONSORBLOCK, params).data?.segments ?? []
    // The ad is skipped in the podcast's other episodes as well.
    const reload = () => queryClient.invalidateQueries({ queryKey: ['get', SPONSORBLOCK] })

    const mark = $api.useMutation('post', '/api/v1/podcasts/episodes/{id}/marked-ads', {
        onSuccess: () => {
            setSelection(null)
            return reload()
        },
        onError: (error: unknown) => {
            const code = (error as { errorCode?: string } | undefined)?.errorCode
            Alert.alert(t(code && KNOWN_ERRORS.includes(code) ? code : 'mark-ad-failed'))
        },
    })
    const unmark = $api.useMutation('delete', '/api/v1/marked-ads/{id}', {
        onSuccess: reload,
        onError: () => Alert.alert(t('mark-ad-failed')),
    })

    const chosen = selection === 'empty' ? null : selection
    return {
        /** The server refuses everyone else. Without a login everyone is its admin. */
        allowed: authType === 'none' || role === 'admin' || role === 'uploader',
        segments,
        marking: selection !== null,
        selection: chosen,
        start: () => setSelection('empty'),
        cancel: () => setSelection(null),
        pick: (idx: number) => setSelection(extendSelection(chosen, idx)),
        save: (lines: Line[]) => {
            const picked = lines.filter(({ idx }) => chosen && idx >= chosen.from && idx <= chosen.to)
            const startMs = picked[0]?.startMs
            const endMs = picked.at(-1)?.endMs
            if (startMs != null && endMs != null) mark.mutate({ ...params, body: { startMs, endMs } })
        },
        isSaving: mark.isPending,
        unmark: (id: string) => unmark.mutate({ params: { path: { id } } }),
        isUnmarking: unmark.isPending,
    }
}
