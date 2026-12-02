import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomInput } from '@/components/CustomInput'
import { Heading1 } from '@/components/Heading1'
import { LoadingSkeletonSpan } from '@/components/ui/LoadingSkeletonSpan'
import { $api } from '@/lib/http'
import { placeholderKeys } from '@/lib/placeholderKeys'
import { NewTagForm } from './NewTagForm'
import { TagRow } from './TagRow'

const SkeletonRow = () => (
    <div className="grid gap-2 p-3 border-b border-b-border md:grid-cols-[1fr_auto_auto_auto]">
        {placeholderKeys(4).map((key) => (
            <LoadingSkeletonSpan key={key} height="30px" loading />
        ))}
    </div>
)

/** Create, rename, recolor and delete the tags podcasts can be sorted into. */
export const TagsPage = () => {
    const { t } = useTranslation()
    const [search, setSearch] = useState('')
    const tagsQuery = $api.useQuery('get', '/api/v1/tags')
    const tags = tagsQuery.data ?? []
    const query = search.trim().toLowerCase()
    const shown = query ? tags.filter((tag) => tag.name.toLowerCase().includes(query)) : tags

    return (
        <div>
            <Heading1>{t('tag_other')}</Heading1>

            <div className="mt-6 mb-6 grid gap-3 md:grid-cols-[1fr_auto_auto]">
                <CustomInput
                    className="w-full"
                    aria-label={t('search')}
                    value={search}
                    onChange={(event) => setSearch(event.target.value)}
                    placeholder={t('search')}
                />
                <NewTagForm tags={tags} />
            </div>

            <div className="rounded-xl border border-border overflow-hidden">
                {!tagsQuery.data ? (
                    placeholderKeys(5).map((key) => <SkeletonRow key={key} />)
                ) : tags.length === 0 ? (
                    <div className="p-4 text-sm text-muted-foreground">{t('no-tags-created')}</div>
                ) : shown.length === 0 ? (
                    <div className="p-4 text-sm text-muted-foreground">
                        {t('no-results-found-for')} "{search}"
                    </div>
                ) : (
                    shown.map((tag) => <TagRow key={tag.id} tag={tag} tags={tags} />)
                )}
            </div>
        </div>
    )
}
