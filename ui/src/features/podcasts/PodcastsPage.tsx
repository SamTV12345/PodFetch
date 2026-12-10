import { ArrowUpDown, Plus, RotateCw, Search } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomInput } from '@/components/CustomInput'
import { CustomSelect } from '@/components/CustomSelect'
import { IconButton } from '@/components/IconButton'
import { PageHeader } from '@/components/PageHeader'
import { LoadingPodcastCard } from '@/components/ui/LoadingPodcastCard'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { $api } from '@/lib/http'
import { placeholderKeys } from '@/lib/placeholderKeys'
import { AddPodcastModal } from './AddPodcastModal'
import { PodcastCard } from './PodcastCard'
import { type SavedFilter, useRememberFilter, useSavedFilter } from './savedFilter'
import { ORDER_OPTIONS, Order, orderOptionValue, type PodcastOrder, toPodcastOrder } from './sorting'

const ALL_TAGS = 'all'

const PodcastGrid = ({ children }: { children: React.ReactNode }) => (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-x-3 gap-y-6 sm:gap-x-4.5 sm:gap-y-8">
        {children}
    </div>
)

const LoadingGrid = () => (
    <PodcastGrid>
        {placeholderKeys(5).map((key) => (
            <LoadingPodcastCard key={key} />
        ))}
    </PodcastGrid>
)

type FilteredPodcastsProps = {
    saved: SavedFilter
    tag: string | undefined
    onlyFavorites: boolean
}

/** Search, sort and the podcasts; starts from the user's saved search and order. */
const FilteredPodcasts = ({ saved, tag, onlyFavorites }: FilteredPodcastsProps) => {
    const { t } = useTranslation()
    const rememberFilter = useRememberFilter()
    const [title, setTitle] = useState(saved.title ?? '')
    const [order, setOrder] = useState<PodcastOrder>(() => toPodcastOrder(saved))
    const searchedTitle = useDebouncedValue(title, 300)

    const podcasts = $api.useQuery('get', '/api/v1/podcasts/search', {
        params: {
            query: {
                title: searchedTitle,
                order: order.ascending ? Order.ASC : Order.DESC,
                orderOption: order.sorting,
                favoredOnly: onlyFavorites,
                tag,
            },
        },
    })
    // A podcast unfavored on the favorites page leaves right away, before any refetch.
    const shown = (podcasts.data ?? []).filter((podcast) => !onlyFavorites || podcast.favorites)

    return (
        <>
            <div className="flex flex-col md:flex-row gap-3 mb-7">
                <span className="flex-1 relative">
                    <CustomInput
                        className="pl-10 w-full"
                        aria-label={t('search')}
                        placeholder={t('search')}
                        value={title}
                        onChange={(event) => {
                            setTitle(event.target.value)
                            rememberFilter({ title: event.target.value })
                        }}
                    />
                    <Search size={16} className="absolute left-2 top-2.5 text-muted-foreground" aria-hidden="true" />
                </span>
                <CustomSelect
                    icon={<ArrowUpDown size={16} aria-hidden="true" />}
                    aria-label={t('sort-by')}
                    options={ORDER_OPTIONS}
                    placeholder={t('sort-by')}
                    value={orderOptionValue(order)}
                    onChange={(value) => {
                        const next = ORDER_OPTIONS.find((option) => option.value === value)
                        if (next) {
                            setOrder(next)
                            rememberFilter({ filter: next.sorting, ascending: next.ascending })
                        }
                    }}
                />
            </div>

            {podcasts.isPending ? (
                <LoadingGrid />
            ) : (
                <PodcastGrid>
                    {shown.map((podcast) => (
                        <PodcastCard podcast={podcast} key={podcast.id} />
                    ))}
                </PodcastGrid>
            )}
        </>
    )
}

export const Podcasts = ({ onlyFavorites = false }: { onlyFavorites?: boolean }) => {
    const { t } = useTranslation()
    const [addModalOpen, setAddModalOpen] = useState(false)
    const [tag, setTag] = useState(ALL_TAGS)
    const refreshAll = $api.useMutation('post', '/api/v1/podcasts/all')
    const tags = $api.useQuery('get', '/api/v1/tags').data ?? []
    const saved = useSavedFilter()
    const tagOptions = [
        ...tags.map((option) => ({ value: option.id, label: option.name })),
        { value: ALL_TAGS, translationKey: 'all' },
    ]

    return (
        <div>
            <AddPodcastModal open={addModalOpen} onOpenChange={setAddModalOpen} />

            <PageHeader
                title={t(onlyFavorites ? 'favorites' : 'all-subscriptions')}
                actions={
                    <>
                        <CustomSelect aria-label={t('tag_other')} options={tagOptions} value={tag} onChange={setTag} />
                        <IconButton
                            label={t('refresh-all-podcasts')}
                            className="grid h-10 w-10 place-items-center rounded-lg border border-input bg-card text-foreground transition-colors hover:bg-accent"
                            onClick={() => refreshAll.mutate({})}
                        >
                            <RotateCw size={16} aria-hidden="true" />
                        </IconButton>
                        <CustomButtonPrimary onClick={() => setAddModalOpen(true)}>
                            <Plus size={16} aria-hidden="true" />
                            {t('add-new')}
                        </CustomButtonPrimary>
                    </>
                }
            />

            {saved.data ? (
                <FilteredPodcasts
                    saved={saved.data}
                    tag={tag === ALL_TAGS ? undefined : tag}
                    onlyFavorites={onlyFavorites}
                />
            ) : (
                <LoadingGrid />
            )}
        </div>
    )
}
