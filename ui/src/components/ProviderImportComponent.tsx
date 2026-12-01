import { Plus, Search } from 'lucide-react'
import { type FC, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import type { AddTypes } from '../models/AddTypes'
import type { AgnosticPodcastDataModel } from '../models/PodcastAddModel'
import { handleAddPodcast } from '../utils/ErrorSnackBarResponses'
import { $api } from '../utils/http'
import { useDebouncedValue } from '../utils/useDebouncedValue'
import { CustomButtonSecondary } from './CustomButtonSecondary'
import { CustomInput } from './CustomInput'
import { Spinner } from './Spinner'

type ProviderImportComponent = {
    selectedSearchType: AddTypes
    onClose?: () => void
}

export type AddPostPostModel = {
    trackId: number
    userId: number
}

export const ProviderImportComponent: FC<ProviderImportComponent> = ({ selectedSearchType, onClose }) => {
    const [searchText, setSearchText] = useState<string>('')
    const debouncedSearchText = useDebouncedValue(searchText.trim(), 500)
    const { t } = useTranslation()
    const addPodcastFromItunes = $api.useMutation('post', '/api/v1/podcasts/itunes')
    const addPodcastFromPodindex = $api.useMutation('post', '/api/v1/podcasts/podindex')
    const searchQuery = $api.useQuery(
        'get',
        '/api/v1/podcasts/{type_of}/{podcast}/search',
        {
            params: {
                path: {
                    type_of: selectedSearchType === 'itunes' ? 0 : 1,
                    podcast: debouncedSearchText,
                },
            },
        },
        { enabled: debouncedSearchText.length > 0 },
    )

    const searchedPodcasts = useMemo((): AgnosticPodcastDataModel[] | undefined => {
        const v = searchQuery.data
        if (v && 'resultCount' in v) {
            return v.results.map((podcast) => ({
                title: podcast.collectionName ?? '',
                artist: podcast.artistName ?? '',
                id: podcast.trackId ?? 0,
                imageUrl: podcast.artworkUrl600 ?? '',
            }))
        }
        if (v && 'feeds' in v) {
            return v.feeds.map((podcast) => ({
                title: podcast.title ?? '',
                artist: podcast.author ?? '',
                id: podcast.id ?? 0,
                imageUrl: podcast.artwork ?? '',
            }))
        }
        return undefined
    }, [searchQuery.data])

    const addPodcast = (podcast: AddPostPostModel) => {
        switch (selectedSearchType) {
            case 'itunes': {
                addPodcastFromItunes
                    .mutateAsync({
                        body: podcast,
                    })
                    .then(() => {
                        onClose?.()
                        handleAddPodcast(200, searchedPodcasts?.find((v) => v.id === podcast.trackId)?.title ?? '', t)
                    })
                    .catch((err) => {
                        if (err.response?.status)
                            handleAddPodcast(
                                err.response.status,
                                searchedPodcasts?.find((v) => v.id === podcast.trackId)?.title ?? '',
                                t,
                            )
                    })
                break
            }
            case 'podindex': {
                addPodcastFromPodindex
                    .mutateAsync({
                        body: podcast,
                    })
                    .then(() => {
                        onClose?.()
                        handleAddPodcast(200, searchedPodcasts?.find((v) => v.id === podcast.trackId)?.title ?? '', t)
                    })
                    .catch((err) => {
                        if (err.response?.status)
                            handleAddPodcast(
                                err.response.status,
                                searchedPodcasts?.find((v) => v.id === podcast.trackId)?.title ?? '',
                                t,
                            )
                    })
                break
            }
        }
    }

    return (
        <div className="flex flex-col gap-8">
            <span className="relative">
                <CustomInput
                    type="text"
                    value={searchText}
                    placeholder={t('search-podcast')!}
                    className="pl-10 w-full"
                    onChange={(v) => setSearchText(v.target.value)}
                />

                <Search size={16} className="absolute left-2 top-2.5 ui-input-icon" />
            </span>

            {searchQuery.isFetching ? (
                <div className="grid place-items-center">
                    <Spinner className="w-12 h-12" />
                </div>
            ) : (
                searchedPodcasts && (
                    <ul className="flex flex-col gap-6 max-h-80 pr-3 overflow-y-auto">
                        {searchedPodcasts.map((podcast) => {
                            return (
                                <li key={podcast.id} className="flex gap-4 items-center">
                                    <div className="flex-1 flex flex-col gap-1">
                                        <span className="font-bold leading-tight ui-text">{podcast.title}</span>
                                        <span className="leading-tight text-sm ui-text-muted">{podcast.artist}</span>
                                    </div>
                                    <div>
                                        <CustomButtonSecondary
                                            className="flex"
                                            onClick={() => {
                                                addPodcast({
                                                    trackId: podcast.id,
                                                    userId: 1,
                                                })
                                            }}
                                        >
                                            <Plus size={16} />
                                        </CustomButtonSecondary>
                                    </div>
                                </li>
                            )
                        })}
                    </ul>
                )
            )}
        </div>
    )
}
