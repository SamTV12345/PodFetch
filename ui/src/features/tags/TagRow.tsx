import { useQueryClient } from '@tanstack/react-query'
import { type FC, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { CustomInput } from '@/components/CustomInput'
import { CustomSelect } from '@/components/CustomSelect'
import { $api } from '@/lib/http'
import { getKey } from '@/lib/queryKeys'
import { isTakenName, TAG_COLORS, TAG_DOT_CLASS, type Tag, toTagColor } from './tags'
import { useTagsCache } from './useTagsCache'

/** A tag with its name and color editable in place; changes apply on Save. */
export const TagRow: FC<{ tag: Tag; tags: Tag[] }> = ({ tag, tags }) => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()
    const updateCache = useTagsCache()
    const [name, setName] = useState(tag.name)
    const [color, setColor] = useState(toTagColor(tag.color))
    const update = $api.useMutation('put', '/api/v1/tags/{tag_id}')
    const remove = $api.useMutation('delete', '/api/v1/tags/{tag_id}')
    const path = { params: { path: { tag_id: tag.id } } }

    const trimmed = name.trim()
    const changed = trimmed !== tag.name || color !== toTagColor(tag.color)
    const canSave = changed && trimmed !== '' && !isTakenName(trimmed, tags, tag.id) && !update.isPending

    const save = async () => {
        if (!canSave) return
        await update.mutateAsync({ ...path, body: { name: trimmed, color } })
        updateCache((cached) =>
            cached.map((other) => (other.id === tag.id ? { ...other, name: trimmed, color } : other)),
        )
    }

    const onDelete = async () => {
        await remove.mutateAsync(path)
        updateCache((cached) => cached.filter((other) => other.id !== tag.id))
        // Podcast lists show their tags.
        await queryClient.invalidateQueries({ queryKey: getKey('/api/v1/podcasts/search') })
    }

    return (
        <div className="grid items-center gap-2 p-3 border-b last:border-b-0 border-b-border md:grid-cols-[1fr_8rem_auto_auto]">
            <div className="grid grid-cols-[auto_1fr] items-center gap-2">
                <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-full ${TAG_DOT_CLASS[color]}`} />
                <CustomInput
                    aria-label={t('tag-name')}
                    value={name}
                    onChange={(event) => setName(event.target.value)}
                    onKeyDown={(event) => {
                        if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                            void save()
                        }
                    }}
                />
            </div>
            <CustomSelect
                aria-label={t('color')}
                options={TAG_COLORS}
                value={color}
                onChange={(value) => setColor(toTagColor(value))}
            />
            <CustomButtonSecondary disabled={!canSave} onClick={save}>
                {t('save')}
            </CustomButtonSecondary>
            <button
                type="button"
                className="px-3 py-2 rounded-md text-destructive-foreground bg-destructive hover:bg-destructive/85 disabled:opacity-50"
                onClick={onDelete}
                disabled={remove.isPending}
            >
                {t('delete')}
            </button>
        </div>
    )
}
