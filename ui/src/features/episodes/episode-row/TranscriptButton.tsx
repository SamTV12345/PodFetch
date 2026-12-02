import { Captions } from 'lucide-react'
import type { FC } from 'react'
import { useTranslation } from 'react-i18next'
import { IconButton } from '@/components/IconButton'
import { $api } from '@/lib/http'
import { enqueueSnackbar } from '@/lib/toast'
import { cn } from '@/lib/utils'
import type { components } from '../../../../schema'

type Transcript = components['schemas']['TranscriptDto']

type TranscriptState = 'none' | 'pending' | 'done' | 'failed'

const stateOf = (generated: Transcript | undefined): TranscriptState => {
    if (!generated) return 'none'
    if (generated.error || generated.status === 'failed') return 'failed'
    return generated.status === 'parsed' ? 'done' : 'pending'
}

const LABEL_KEYS: Record<TranscriptState, string> = {
    none: 'transcribe',
    pending: 'transcription-pending',
    done: 'transcript',
    failed: 'transcription-failed',
}

/** Shows whether an episode has a generated transcript, and requests one (or a retry). */
export const TranscriptButton: FC<{ episodeId: string }> = ({ episodeId }) => {
    const { t } = useTranslation()
    const path = { params: { path: { id: episodeId } } }
    const transcripts = $api.useQuery('get', '/api/v1/podcasts/episodes/{id}/transcripts', path)
    const transcribe = $api.useMutation('post', '/api/v1/podcasts/episodes/{id}/transcribe')

    const generated = transcripts.data?.find((transcript) => transcript.source === 'generated')
    const state = stateOf(generated)
    // Only a missing or failed transcript can be (re)requested.
    const canRequest = state === 'none' || state === 'failed'

    const request = async () => {
        await transcribe.mutateAsync(path)
        enqueueSnackbar(t('transcription-pending'), { variant: 'success' })
        await transcripts.refetch()
    }

    return (
        <IconButton
            label={t(LABEL_KEYS[state])}
            {...(state === 'failed' && generated?.error ? { title: generated.error } : {})}
            data-testid="transcribe-episode"
            className={cn(
                'grid h-9 w-9 place-items-center rounded-lg hover:bg-accent',
                state === 'none' && 'text-muted-foreground hover:text-foreground',
                state === 'pending' && 'text-muted-foreground animate-pulse cursor-auto',
                state === 'done' && 'text-foreground cursor-auto',
                state === 'failed' && 'text-destructive',
            )}
            onClick={() => {
                if (canRequest) {
                    request().catch(() => {
                        // e.g. 409 while a job runs - reported by the HTTP middleware
                    })
                }
            }}
        >
            <Captions size={18} aria-hidden="true" />
        </IconButton>
    )
}
