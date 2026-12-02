import { useQueryClient } from '@tanstack/react-query'
import type { KeyboardEvent } from 'react'
import { useTranslation } from 'react-i18next'
import { $api } from '@/lib/http'
import { updateCachedPodcast } from './api'

export type EditableHeadingProps = {
    initialText: string
    allowedToEdit?: boolean
    podcastId: string
}

/** The podcast name; admins rename it in place, saved when the heading loses focus. */
export const EditableHeading = ({ initialText, allowedToEdit = false, podcastId }: EditableHeadingProps) => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()
    const rename = $api.useMutation('put', '/api/v1/podcasts/{id}/name')

    const save = (field: HTMLInputElement) => {
        const name = field.value.trim()
        if (!name) {
            // A podcast needs a name: put the old one back.
            field.value = initialText
            return
        }
        if (name === initialText) {
            return
        }
        rename.mutate(
            { params: { path: { id: podcastId } }, body: { name } },
            { onSuccess: () => updateCachedPodcast(queryClient, podcastId, (podcast) => ({ ...podcast, name })) },
        )
    }

    const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
        if (event.key === 'Enter') {
            event.currentTarget.blur()
        }
        if (event.key === 'Escape') {
            event.currentTarget.value = initialText
            event.currentTarget.blur()
        }
    }

    return (
        <h1 className="font-heading text-3xl font-bold leading-[1.1] tracking-[-0.02em] text-foreground sm:text-4xl">
            {allowedToEdit ? (
                <input
                    // A new name from elsewhere resets the field.
                    key={initialText}
                    defaultValue={initialText}
                    aria-label={t('podcast-name')}
                    onBlur={(event) => save(event.currentTarget)}
                    onKeyDown={onKeyDown}
                    className="field-sizing-content max-w-full bg-transparent font-bold rounded-sm focus:outline-2 focus:outline-offset-2 focus:outline-ring"
                />
            ) : (
                initialText
            )}
        </h1>
    )
}
