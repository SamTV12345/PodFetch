import { type FC, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useDebounce } from '../utils/useDebounce'
import { handleAddPodcast } from '../utils/ErrorSnackBarResponses'
import useCommon from '../store/CommonSlice'
import type { AddTypes } from '../models/AddTypes'
import type { AgnosticPodcastDataModel} from '../models/PodcastAddModel'
import { CustomButtonSecondary } from './CustomButtonSecondary'
import { CustomInput } from './CustomInput'
import { Spinner } from './Spinner'
import { Plus, Search } from 'lucide-react'
import {$api} from "../utils/http";

type ProviderImportComponent = {
    selectedSearchType: AddTypes,
    onClose?: () => void
}

export type AddPostPostModel = {
    trackId: number,
    userId: number
}

export const ProviderImportComponent: FC<ProviderImportComponent> = ({ selectedSearchType, onClose }) => {
    const setSearchedPodcasts = useCommon(state => state.setSearchedPodcasts)
    const searchedPodcasts = useCommon(state => state.searchedPodcasts)
    const [loading, setLoading] = useState<boolean>()
    const [searchText, setSearchText] = useState<string>('')
    const { t } = useTranslation()
    const addPodcastFromItunes = $api.useMutation('post', '/api/v1/podcasts/itunes')
    const addPodcastFromPodindex = $api.useMutation('post', '/api/v1/podcasts/podindex')
    const searchProviderMutation = $api.useMutation('get', '/api/v1/podcasts/{type_of}/{podcast}/search')

    const addPodcast = (podcast: AddPostPostModel) => {
        switch (selectedSearchType) {
            case "itunes": {
                addPodcastFromItunes.mutateAsync({
                    body: podcast
                })
                    .then(() => {
                        onClose?.()
                        handleAddPodcast(200,
                            searchedPodcasts?.find((v) => v.id === podcast.trackId)?.title ?? '', t)
                    })
                    .catch((err) => {
                        if (err.response?.status) handleAddPodcast(err.response.status,
                            searchedPodcasts?.find((v) => v.id === podcast.trackId)?.title ?? '', t)
                    })
                break
            }
            case "podindex": {
                addPodcastFromPodindex.mutateAsync({
                    body: podcast
                })
                    .then(() => {
                        onClose?.()
                        handleAddPodcast(200,
                            searchedPodcasts?.find((v) => v.id === podcast.trackId)?.title ?? '', t)
                    })
                    .catch((err) => {
                        if (err.response?.status) handleAddPodcast(err.response.status,
                            searchedPodcasts?.find((v) => v.id === podcast.trackId)?.title ?? '', t)
                    })
                break
            }
        }
    }

    useDebounce(() => {
        setLoading(true)
        searchProviderMutation.mutateAsync({
            params: {
                path: {
                    type_of: selectedSearchType === 'itunes' ? 0 : 1,
                    podcast: searchText
                }
            }
        }).then((v) => {
            if (v && "resultCount" in v) {
                setSearchedPodcasts(v.results.map((podcast): AgnosticPodcastDataModel => ({
                    title: podcast.collectionName!,
                    artist: podcast.artistName!,
                    id: podcast.trackId!,
                    imageUrl: podcast.artworkUrl600!
                })))
            } else if (v && "feeds" in v) {
                setSearchedPodcasts(v.feeds.map((podcast): AgnosticPodcastDataModel => ({
                    title: podcast.title!,
                    artist: podcast.author!,
                    id: podcast.id!,
                    imageUrl: podcast.artwork!
                })))
            }
        }).finally(() => setLoading(false))
    }, 2000, [searchText])

    return (
        <div className="flex flex-col gap-8">
            <span className="relative">
                <CustomInput type="text" value={searchText} placeholder={t('search-podcast')!} className="pl-10 w-full" onChange={(v) => setSearchText(v.target.value)} />

                <Search size={16} className="absolute left-2 top-2.5 ui-input-icon" />
            </span>

            {loading ? (
                <div className="grid place-items-center">
                    <Spinner className="w-12 h-12"/>
                </div>
            ) : searchedPodcasts && (
                <ul className="flex flex-col gap-6 max-h-80 pr-3 overflow-y-auto">
                    {searchedPodcasts.map((podcast, index) => {
                        return (
                            <li key={index} className="flex gap-4 items-center">
                                <div className="flex-1 flex flex-col gap-1">
                                    <span className="font-bold leading-tight ui-text">{podcast.title}</span>
                                    <span className="leading-tight text-sm ui-text-muted">{podcast.artist}</span>
                                </div>
                                <div>
                                    <CustomButtonSecondary className="flex" onClick={() => {
                                        addPodcast({
                                            trackId: podcast.id,
                                            userId:1
                                        })
                                    }}><Plus size={16} /></CustomButtonSecondary>
                                </div>
                            </li>
                        )
                    })}
                </ul>
            )}
        </div>
    )
}
