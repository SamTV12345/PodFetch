import { Search } from 'lucide-react'
import { type FC, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomInput } from '@/components/CustomInput'
import { EmptyResultIcon } from '@/components/icons/EmptyResultIcon'
import { SafeHtml } from '@/components/SafeHtml'
import { Spinner } from '@/components/Spinner'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { $api } from '@/lib/http'
import { formatTime } from '@/lib/time'
import type { components } from '../../../schema'

type EpisodeSearchProps = {
    classNameResults?: string
    onClickResult?: (e: components['schemas']['PodcastEpisodeDto']) => void
    resultsMaxHeight?: string
    showBlankState?: boolean
}

export const EpisodeSearch: FC<EpisodeSearchProps> = ({
    classNameResults = '',
    onClickResult = () => null,
    resultsMaxHeight = 'none',
    showBlankState = true,
}) => {
    const [searchName, setSearchName] = useState<string>('')
    const query = useDebouncedValue(searchName.trim(), 500)
    const { t } = useTranslation()
    const search = $api.useQuery(
        'get',
        '/api/v1/podcasts/{podcast}/query',
        { params: { path: { podcast: query } } },
        { enabled: query.length > 0 },
    )
    const searching = search.isFetching
    const searchResults = query ? (search.data ?? []) : []

    return (
        <>
            {/* Search field */}
            <div className="flex items-center relative">
                <CustomInput
                    className="pl-10 w-full"
                    id="search-input"
                    aria-label={t('search-episodes')}
                    onChange={(v) => setSearchName(v.target.value)}
                    placeholder={t('search-episodes')}
                    type="text"
                    value={searchName}
                />

                <Search size={16} className="absolute left-2 text-muted-foreground" aria-hidden="true" />
            </div>

            {
                /* Results */
                searching ? (
                    <div className="grid place-items-center p-6">
                        <Spinner className="w-12 h-12" />
                    </div>
                ) : searchResults.length === 0 ? (
                    <div className="grid place-items-center py-4">
                        {searchName ? (
                            <span className="p-3 text-muted-foreground">
                                {t('no-results-found-for')} "<span className="text-foreground">{searchName}</span>"
                            </span>
                        ) : (
                            showBlankState && <EmptyResultIcon />
                        )}
                    </div>
                ) : (
                    <ul
                        className={`flex min-w-0 flex-col gap-10 overflow-y-auto overflow-x-hidden my-4 px-6 py-6 scrollbox-y ${classNameResults}`}
                        style={{ maxHeight: resultsMaxHeight }}
                    >
                        {searchResults.map((episode) => (
                            <li key={episode.episode_id}>
                                <button
                                    type="button"
                                    className="flex w-full min-w-0 min-h-24 gap-4 cursor-pointer group overflow-hidden text-left rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
                                    onClick={() => {
                                        onClickResult(episode)
                                    }}
                                >
                                    {/* Thumbnail */}
                                    <img
                                        alt={episode.name}
                                        className="
                                hidden xs:block
                                shrink-0
                                rounded-lg w-32 transition-shadow group-hover:shadow-lifted
                            "
                                        src={episode.image_url}
                                    />

                                    {/* Information */}
                                    <div className="flex min-w-0 flex-col gap-2">
                                        <span className="text-sm text-muted-foreground">
                                            {formatTime(episode.date_of_recording)}
                                        </span>
                                        <span className="font-bold leading-tight text-foreground transition-color group-hover:text-muted-foreground break-words [overflow-wrap:anywhere]">
                                            {episode.name}
                                        </span>
                                        <SafeHtml
                                            as="span"
                                            className="block leading-[1.75] line-clamp-3 text-sm text-foreground break-words [overflow-wrap:anywhere]"
                                            html={episode.description}
                                        />
                                    </div>
                                </button>
                            </li>
                        ))}
                    </ul>
                )
            }
        </>
    )
}
