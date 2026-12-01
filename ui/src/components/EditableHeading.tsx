import { useQueryClient } from '@tanstack/react-query'
import { type FC, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { updateCachedPodcast } from '../api/podcasts'
import { $api } from '../utils/http'

export type EditableHeadingProps = {
    initialText: string
    allowedToEdit?: boolean
    podcastId: string
}

export const EditableHeading: FC<EditableHeadingProps> = ({ initialText, allowedToEdit, podcastId }) => {
    const { t } = useTranslation()
    const [text, setText] = useState<string>(initialText)
    const updateTitleOfPodcast = $api.useMutation('put', '/api/v1/podcasts/{id}/name')
    const queryClient = useQueryClient()
    const _queryClient2 = $api.useQuery('get', '/api/v1/podcasts/{id}', {
        params: {
            path: {
                id: podcastId,
            },
        },
    })

    return (
        // biome-ignore lint/a11y/noNoninteractiveElementInteractions: an editable heading (role textbox) for admins; saves on blur
        <h1
            onBlur={() => {
                updateTitleOfPodcast
                    .mutateAsync({
                        params: {
                            path: {
                                id: podcastId,
                            },
                        },
                        body: {
                            name: text,
                        },
                    })
                    .then(() => {
                        updateCachedPodcast(queryClient, podcastId, (podcast) => ({ ...podcast, name: text }))
                    })
            }}
            className="inline align-middle mr-2 font-bold leading-none! text-3xl xs:text-4xl ui-text"
            contentEditable={allowedToEdit}
            {...(allowedToEdit ? { role: 'textbox', 'aria-label': t('podcast-name'), tabIndex: 0 } : {})}
            suppressContentEditableWarning={allowedToEdit}
            onInput={(event) => {
                setText(event.currentTarget.textContent ?? '')
            }}
        >
            {initialText}
        </h1>
    )
}
