import { Plus, Search } from 'lucide-react'
import { type FC, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { CustomInput } from '@/components/CustomInput'
import { Spinner } from '@/components/Spinner'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { $api } from '@/lib/http'
import type { AddTypes } from './AddTypes'
import type { AgnosticPodcastDataModel } from './PodcastAddModel'
import { useAddPodcast } from './useAddPodcast'

type ProviderImportComponent = {
    selectedSearchType: AddTypes
    onClose?: () => void
}

export const ProviderImportComponent: FC<ProviderImportComponent> = ({ selectedSearchType, onClose }) => {
    const [searchText, setSearchText] = useState<string>('')
    const debouncedSearchText = useDebouncedValue(searchText.trim(), 500)
    const { t } = useTranslation()
    const { addFromDirectory } = useAddPodcast()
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

    const addPodcast = (podcast: AgnosticPodcastDataModel) => {
        addFromDirectory(selectedSearchType === 'itunes' ? 'itunes' : 'podindex', podcast.id, podcast.title)
            .then(() => onClose?.())
            .catch(() => {
                // reported by the HTTP middleware; keep the dialog open
            })
    }

    return (
        <div className="flex flex-col gap-8">
            <span className="relative">
                <CustomInput
                    type="text"
                    value={searchText}
                    placeholder={t('search-podcast')}
                    className="pl-10 w-full"
                    onChange={(v) => setSearchText(v.target.value)}
                />

                <Search size={16} className="absolute left-2 top-2.5 text-muted-foreground" />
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
                                        <span className="font-bold leading-tight text-foreground">{podcast.title}</span>
                                        <span className="leading-tight text-sm text-muted-foreground">
                                            {podcast.artist}
                                        </span>
                                    </div>
                                    <div>
                                        <CustomButtonSecondary
                                            className="flex"
                                            onClick={() => {
                                                addPodcast(podcast)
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
