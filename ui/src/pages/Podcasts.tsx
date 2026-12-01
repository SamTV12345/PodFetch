import { useQueryClient } from '@tanstack/react-query'
import { ArrowUpDown, Plus, RotateCw, Search } from 'lucide-react'
import { type FC, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { components } from '../../schema'
import { AddPodcastModal } from '../components/AddPodcastModal'
import { CustomButtonPrimary } from '../components/CustomButtonPrimary'
import { CustomInput } from '../components/CustomInput'
import { CustomSelect, type Option } from '../components/CustomSelect'
import { Heading1 } from '../components/Heading1'
import { IconButton } from '../components/IconButton'
import { PodcastCard } from '../components/PodcastCard'
import { LoadingPodcastCard } from '../components/ui/LoadingPodcastCard'
import { Order } from '../models/Order'
import { $api } from '../utils/http'
import { placeholderKeys } from '../utils/placeholderKeys'
import {
    type OrderCriteriaSortingType,
    TIME_ASCENDING,
    TIME_DESCENDING,
    TITLE_ASCENDING,
    TITLE_DESCENDING,
} from '../utils/Utilities'

type Filter = components['schemas']['Filter']

interface PodcastsProps {
    onlyFavorites?: boolean
}

const orderOptions = [
    { value: JSON.stringify(TIME_ASCENDING), label: '1.1.-31.12' },
    { value: JSON.stringify(TIME_DESCENDING), label: '31.12-1.1' },
    { value: JSON.stringify(TITLE_ASCENDING), label: 'A-Z' },
    { value: JSON.stringify(TITLE_DESCENDING), label: 'Z-A' },
]

const allTags: Option = {
    translationKey: 'all',
    value: 'all',
}

export const Podcasts: FC<PodcastsProps> = ({ onlyFavorites }) => {
    const queryClient = useQueryClient()
    const { t } = useTranslation()
    const [addModalOpen, setAddModalOpen] = useState(false)
    const [tagsVal, setTagVal] = useState<Option>(() => allTags)

    const refreshAllPodcasts = $api.useMutation('post', '/api/v1/podcasts/all')
    const tags = $api.useQuery('get', '/api/v1/tags')
    const filters = $api.useQuery('get', '/api/v1/podcasts/filter')
    const tag = useMemo(() => {
        if (tagsVal.value === 'all') {
            return undefined
        }
        return tagsVal.value
    }, [tagsVal])
    const podcasts = $api.useQuery(
        'get',
        '/api/v1/podcasts/search',
        {
            params: {
                query: {
                    title: filters?.data?.title,
                    order: filters?.data?.ascending ? Order.ASC : Order.DESC,
                    orderOption: filters?.data?.filter,
                    favoredOnly: !!onlyFavorites,
                    tag: tag,
                },
            },
        },
        {
            // The search persists the sort order it is called with. Running it
            // before the saved filter is loaded would store "Z-A" (DESC without
            // an order option) as the user's filter on every page load.
            enabled: filters.isSuccess,
        },
    )
    const memorizedSelection = useMemo(() => {
        return JSON.stringify({ sorting: filters?.data?.filter?.toUpperCase(), ascending: filters?.data?.ascending })
    }, [filters])

    const mappedTagsOptions = useMemo(() => {
        if (tags.isLoading || !tags.data) {
            return []
        }
        const mappedTags = tags.data.map((tag) => {
            return {
                value: tag.id,
                label: tag.name,
            } satisfies Option
        })
        return [...mappedTags, allTags]
    }, [tags])

    const podcastsToShow = useMemo(() => {
        if (podcasts.isLoading || !podcasts.data) {
            return []
        }
        if (onlyFavorites) {
            return podcasts.data.filter((podcast) => podcast.favorites)
        }
        return podcasts.data
    }, [podcasts, onlyFavorites])

    return (
        <div>
            <AddPodcastModal open={addModalOpen} onOpenChange={setAddModalOpen} />

            {/* Title and Add button */}
            <div className="flex flex-col xs:flex-row items-start xs:items-center justify-between gap-4 mb-10">
                <div className="flex gap-2 items-center">
                    {onlyFavorites ? (
                        <Heading1>{t('favorites')}</Heading1>
                    ) : (
                        <Heading1>{t('all-subscriptions')}</Heading1>
                    )}

                    <IconButton
                        label={t('refresh-all-podcasts')}
                        className="cursor-pointer ui-icon hover:ui-icon-hover"
                        onClick={() => {
                            refreshAllPodcasts.mutate({})
                        }}
                    >
                        <RotateCw size={20} aria-hidden="true" />
                    </IconButton>
                    <div>
                        <CustomSelect
                            options={mappedTagsOptions}
                            value={tagsVal.value}
                            onChange={(v) => {
                                const tag = mappedTagsOptions.find((e) => e.value === v)
                                if (tag) {
                                    setTagVal(tag)
                                }
                            }}
                        />
                    </div>
                </div>

                <CustomButtonPrimary
                    className="flex items-center"
                    onClick={() => {
                        setAddModalOpen(true)
                    }}
                >
                    <Plus size={16} /> {t('add-new')}
                </CustomButtonPrimary>
            </div>

            {/* Search/sort */}
            <div className="flex flex-col md:flex-row gap-4 mb-10">
                <span className="flex-1 relative">
                    <CustomInput
                        className="pl-10 w-full"
                        type="text"
                        onChange={(v) =>
                            queryClient.setQueryData(['get', '/api/v1/podcasts/filter'], {
                                ...(filters.data as Filter),
                                title: v.target.value,
                            })
                        }
                        placeholder={t('search')}
                        value={filters?.data?.title || ''}
                    />

                    <Search size={16} className="absolute left-2 top-2.5 ui-input-icon" />
                </span>

                <CustomSelect
                    icon={<ArrowUpDown size={16} />}
                    onChange={(v) => {
                        const converted = JSON.parse(v) as OrderCriteriaSortingType
                        queryClient.setQueryData(['get', '/api/v1/podcasts/filter'], {
                            ...filters.data,
                            filter: converted.sorting,
                            ascending: converted.ascending,
                        })
                    }}
                    options={orderOptions}
                    placeholder={t('sort-by')}
                    value={memorizedSelection}
                />
            </div>

            {/* Podcast list */}
            <div className="grid grid-cols-1 xs:grid-cols-2 sm:grid-cols-3 md:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 gap-x-8 gap-y-12">
                {podcasts.isLoading || !podcasts.data
                    ? placeholderKeys(5).map((key) => <LoadingPodcastCard key={key} />)
                    : podcastsToShow.map((podcast) => {
                          return <PodcastCard podcast={podcast} key={podcast.id} />
                      })}
            </div>
        </div>
    )
}
