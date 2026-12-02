import { type FC, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomInput } from '@/components/CustomInput'
import { CustomSelect } from '@/components/CustomSelect'
import { $api } from '@/lib/http'
import { isTakenName, TAG_COLORS, type Tag, type TagColor, toTagColor } from './tags'
import { useTagsCache } from './useTagsCache'

/** Name and color of a new tag. */
export const NewTagForm: FC<{ tags: Tag[] }> = ({ tags }) => {
    const { t } = useTranslation()
    const updateCache = useTagsCache()
    const [name, setName] = useState('')
    const [color, setColor] = useState<TagColor>('Green')
    const create = $api.useMutation('post', '/api/v1/tags')

    const trimmed = name.trim()
    const canCreate = trimmed !== '' && !isTakenName(trimmed, tags) && !create.isPending

    const submit = async () => {
        if (!canCreate) return
        const created = await create.mutateAsync({ body: { name: trimmed, color } })
        if (created) {
            updateCache((cached) => [...cached, created])
        }
        setName('')
        setColor('Green')
    }

    return (
        <>
            <CustomInput
                className="w-full md:min-w-56"
                aria-label={t('tag-add-placeholder')}
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder={t('tag-add-placeholder')}
                onKeyDown={(event) => {
                    // Enter also confirms an IME composition - not a submit then.
                    if (event.key === 'Enter' && !event.nativeEvent.isComposing) {
                        void submit()
                    }
                }}
            />
            <div className="grid grid-cols-[8rem_auto] gap-2">
                <CustomSelect
                    aria-label={t('color')}
                    options={TAG_COLORS}
                    value={color}
                    onChange={(value) => setColor(toTagColor(value))}
                />
                <CustomButtonPrimary disabled={!canCreate} onClick={submit}>
                    {t('add')}
                </CustomButtonPrimary>
            </div>
        </>
    )
}
