import { useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useCurrentUser } from '@/features/auth/useCurrentUser'
import { APIError } from '@/lib/errors'
import { $api } from '@/lib/http'
import { getKey } from '@/lib/queryKeys'
import { enqueueSnackbar } from '@/lib/toast'
import type { components } from '../../../schema'

type Line = components['schemas']['TranscriptSegmentDto']
type Segment = components['schemas']['SponsorSegmentDto']
/** The first and the last line of the ad being marked, by index. */
export type Selection = { from: number; to: number }

const SPONSORBLOCK = '/api/v1/podcasts/episodes/{id}/sponsorblock'

/** The first tap picks a line, the second one the other end; the next starts over. */
export const extendSelection = (selection: Selection | null, idx: number): Selection =>
    selection === null || selection.from !== selection.to
        ? { from: idx, to: idx }
        : { from: Math.min(selection.from, idx), to: Math.max(selection.to, idx) }

/** The marked ad a line of the transcript belongs to. */
export const markedAdOf = (segments: Segment[], { startMs, endMs }: Line) => {
    if (startMs == null || endMs == null) return undefined
    const middle = (startMs + endMs) / 2
    return segments.find((segment) => segment.markedAdId && segment.startMs <= middle && middle <= segment.endMs)
}

/** Marking ads in the transcript of an episode, for everyone who hears the podcast. */
export const useMarkedAds = (episodeId: string) => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()
    const role = useCurrentUser().data?.role
    /** Not null while the user picks the lines of an ad. */
    const [selection, setSelection] = useState<Selection | 'empty' | null>(null)

    const params = { params: { path: { id: episodeId } } }
    const segments = $api.useQuery('get', SPONSORBLOCK, params).data?.segments ?? []
    // The ad is skipped in the podcast's other episodes as well.
    const reload = () => queryClient.invalidateQueries({ queryKey: getKey(SPONSORBLOCK) })

    // The HTTP client shows the errors that have a translation itself.
    const onError = (error: unknown) => {
        if (!(error instanceof APIError)) enqueueSnackbar(t('UNKNOWN_ERROR'), { variant: 'error' })
    }

    const mark = $api.useMutation('post', '/api/v1/podcasts/episodes/{id}/marked-ads', {
        onSuccess: () => {
            setSelection(null)
            enqueueSnackbar(t('ad-marked'), { variant: 'success' })
            return reload()
        },
        onError,
    })
    const unmark = $api.useMutation('delete', '/api/v1/marked-ads/{id}', {
        onSuccess: () => {
            enqueueSnackbar(t('ad-unmarked'), { variant: 'success' })
            return reload()
        },
        onError,
    })

    const chosen = selection === 'empty' ? null : selection
    return {
        /** The server refuses everyone else. */
        allowed: role === 'admin' || role === 'uploader',
        segments,
        marking: selection !== null,
        selection: chosen,
        start: () => setSelection('empty'),
        cancel: () => setSelection(null),
        pick: (idx: number) => setSelection(extendSelection(chosen, idx)),
        save: (lines: Line[]) => {
            const picked = lines.filter((line) => chosen && line.idx >= chosen.from && line.idx <= chosen.to)
            const startMs = picked[0]?.startMs
            const endMs = picked.at(-1)?.endMs
            if (startMs != null && endMs != null) mark.mutate({ ...params, body: { startMs, endMs } })
        },
        isSaving: mark.isPending,
        unmark: (id: string) => unmark.mutate({ params: { path: { id } } }),
        isUnmarking: unmark.isPending,
    }
}
