import { Plus, Tag as TagIcon } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomCheckbox } from '@/components/CustomCheckbox'
import { CustomInput } from '@/components/CustomInput'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { isTakenName } from '@/features/tags/tags'
import { $api } from '@/lib/http'
import type { PodcastDto } from './api'
import { useCreatePodcastTag, useTogglePodcastTag } from './usePodcastMutations'

type PodcastTagEditorProps = {
    podcast: PodcastDto
}

/** The popover body; it unmounts on close, which also drops a half-typed tag name. */
const TagEditorContent = ({ podcast }: PodcastTagEditorProps) => {
    const { t } = useTranslation()
    const tags = $api.useQuery('get', '/api/v1/tags').data ?? []
    const toggleTag = useTogglePodcastTag(podcast.id)
    const createTag = useCreatePodcastTag(podcast.id)
    const [newTag, setNewTag] = useState('')
    const assignedIds = new Set(podcast.tags.map((tag) => tag.id))
    const canCreate = newTag.trim() !== '' && !isTakenName(newTag, tags) && !createTag.isPending

    const submitNewTag = (event: FormEvent) => {
        event.preventDefault()
        if (canCreate) {
            createTag.mutate(newTag, { onSuccess: () => setNewTag('') })
        }
    }

    return (
        <>
            <div className="mb-3 flex items-center justify-between">
                <h3 className="font-semibold text-foreground">{t('tag_other')}</h3>
                <span className="text-xs text-muted-foreground">{podcast.tags.length}</span>
            </div>

            <div className="max-h-48 overflow-y-auto pr-1">
                {tags.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t('no')}</p>
                ) : (
                    <div className="flex flex-col gap-1">
                        {tags.map((tag) => {
                            const id = `podcast-${podcast.id}-tag-${tag.id}`
                            return (
                                <label
                                    key={tag.id}
                                    htmlFor={id}
                                    className="grid grid-cols-[auto_1fr] items-center gap-3 rounded-md px-2 py-1 hover:bg-field cursor-pointer"
                                >
                                    <CustomCheckbox
                                        id={id}
                                        value={assignedIds.has(tag.id)}
                                        onChange={(checked) => toggleTag.mutate({ tag, assigned: checked === true })}
                                    />
                                    <span className="text-sm text-foreground">{tag.name}</span>
                                </label>
                            )
                        })}
                    </div>
                )}
            </div>

            <form onSubmit={submitNewTag} className="mt-3 grid grid-cols-[1fr_auto] items-center gap-2">
                <CustomInput
                    className="py-1.5"
                    aria-label={t('tag-add-placeholder')}
                    placeholder={t('tag-add-placeholder')}
                    value={newTag}
                    onChange={(event) => setNewTag(event.target.value)}
                />
                <button
                    className="inline-flex h-8 w-8 items-center justify-center rounded-md bg-foreground hover:bg-foreground/85 disabled:opacity-50"
                    type="submit"
                    disabled={!canCreate}
                    aria-label={t('tag-add-placeholder')}
                >
                    <Plus size={16} className="text-background" aria-hidden="true" />
                </button>
            </form>
        </>
    )
}

export const PodcastTagEditor = ({ podcast }: PodcastTagEditorProps) => {
    const { t } = useTranslation()

    return (
        <Popover modal>
            <PopoverTrigger
                render={
                    <button
                        className="inline-flex shrink-0 items-center gap-1 rounded-md border border-border px-2 py-1 text-xs text-foreground hover:bg-field hover:text-muted-foreground"
                        type="button"
                    >
                        <TagIcon size={14} aria-hidden="true" />
                        {t('tag_other')}
                    </button>
                }
            />
            <PopoverContent align="end" side="top" sideOffset={8} className="w-72 p-4">
                <TagEditorContent podcast={podcast} />
            </PopoverContent>
        </Popover>
    )
}
