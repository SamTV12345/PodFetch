import { type FC, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { CustomSelect } from '@/components/CustomSelect'
import { useAddPodcast } from '@/features/podcasts/useAddPodcast'
import { $api } from '@/lib/http'
import type { components } from '../../../schema'
import { FeedTiles } from './FeedTiles'
import { COUNTRY_OPTIONS } from './locales'
import { PodcastTile, TileGrid } from './PodcastTile'
import { useCategories, useMe } from './useDiscoverData'

/** The selected trending category lives in the URL, so the Categories tab can link to it. */
const CATEGORY_PARAM = 'category'
/** The same for the iTunes genre of the charts, used when Podcast Index is not set up. */
const GENRE_PARAM = 'genre'

const PODINDEX_DOCS = 'https://podfetch-docs.samtv.fyi/podindex.html'

const ignore = () => {
    // reported by the HTTP middleware
}

/** Trending and Podcast Index based suggestions need an API key on the server. */
const usePodindexConfigured = () => $api.useQuery('get', '/api/v1/sys/config').data?.podindexConfigured

/** A country for the charts: the user's own, else the browser's region, else the US. */
export const chartCountry = (userCountry: string | null | undefined, browserLanguages: readonly string[]) => {
    if (userCountry && userCountry.length >= 2) {
        return userCountry.toLowerCase()
    }
    for (const language of browserLanguages) {
        const region = language.split('-')[1]
        if (region && /^[a-z]{2}$/i.test(region)) {
            return region.toLowerCase()
        }
    }
    return 'us'
}

const PodindexHint: FC<{ textKey: string }> = ({ textKey }) => {
    const { t } = useTranslation()
    return (
        <p className="mb-4 text-sm text-muted-foreground">
            {t(textKey)}{' '}
            <a
                className="underline underline-offset-2 hover:text-foreground"
                href={PODINDEX_DOCS}
                target="_blank"
                rel="noreferrer"
            >
                {t('discover-podindex-how')}
            </a>
        </p>
    )
}

type ChartEntry = components['schemas']['ItunesChartEntry']

const ChartTiles: FC<{ loading: boolean; entries: ChartEntry[]; emptyText?: string }> = ({
    loading,
    entries,
    emptyText,
}) => {
    const { addFromDirectory } = useAddPodcast()
    return (
        <TileGrid loading={loading} empty={entries.length === 0} emptyText={emptyText}>
            {entries.map((entry) => (
                <PodcastTile
                    key={entry.id}
                    title={entry.name}
                    author={entry.artist}
                    image={entry.image}
                    note={entry.genre}
                    onAdd={() => addFromDirectory('itunes', Number(entry.id), entry.name).catch(ignore)}
                />
            ))}
        </TileGrid>
    )
}

/** Without Podcast Index: Apple's charts in the genres of the library. */
const ChartSuggestions: FC = () => {
    const { t } = useTranslation()
    const me = useMe()
    const country = chartCountry(me?.country, navigator.languages ?? [])
    const suggestions = $api.useQuery('get', '/api/v1/discover/suggestions', {
        params: { query: { country, limit: 50 } },
    })
    return (
        <>
            <PodindexHint textKey="discover-for-you-charts-hint" />
            <ChartTiles
                loading={suggestions.isLoading}
                entries={suggestions.data ?? []}
                emptyText={t('discover-no-results')}
            />
        </>
    )
}

const PodindexForYou: FC = () => {
    const { t } = useTranslation()
    const forYou = $api.useQuery('get', '/api/v1/discover/for-you', { params: { query: { limit: 50 } } })
    return <FeedTiles loading={forYou.isLoading} feeds={forYou.data ?? []} emptyText={t('discover-for-you-empty')} />
}

export const ForYouTab: FC = () => {
    const configured = usePodindexConfigured()
    if (configured === undefined) {
        return null
    }
    return configured ? <PodindexForYou /> : <ChartSuggestions />
}

export const TrendingTab: FC = () => {
    const configured = usePodindexConfigured()
    if (configured === undefined) {
        return null
    }
    return configured ? <PodindexTrending /> : <PodindexHint textKey="discover-trending-needs-podindex" />
}

const PodindexTrending: FC = () => {
    const { t } = useTranslation()
    const me = useMe()
    const categories = useCategories()
    const [searchParams, setSearchParams] = useSearchParams()
    const category = searchParams.get(CATEGORY_PARAM) ?? ''

    const trending = $api.useQuery('get', '/api/v1/discover/trending', {
        params: {
            query: {
                limit: 50,
                ...(category ? { cat: category } : {}),
                ...(me?.language ? { lang: me?.language } : {}),
            },
        },
    })

    return (
        <section>
            <div className="flex items-center gap-3 mb-4">
                <label className="text-sm text-muted-foreground" htmlFor="trending-category">
                    {t('discover-category')}
                </label>
                <CustomSelect
                    id="trending-category"
                    options={categories.map((c) => ({ value: c.podindexId.toString(), label: c.name }))}
                    value={category}
                    onChange={(value) => setSearchParams(value ? { [CATEGORY_PARAM]: value } : {})}
                    placeholder={t('discover-all-categories')}
                />
            </div>
            <FeedTiles loading={trending.isLoading} feeds={trending.data?.feeds ?? []} />
        </section>
    )
}

export const ChartsTab: FC = () => {
    const { t } = useTranslation()
    const me = useMe()
    const categories = useCategories()
    const [searchParams, setSearchParams] = useSearchParams()
    const [country, setCountry] = useState(() => chartCountry(me?.country, navigator.languages ?? []))
    const genre = searchParams.get(GENRE_PARAM) ?? ''
    const setGenre = (value: string) => setSearchParams(value ? { [GENRE_PARAM]: value } : {})

    // One option per iTunes genre (several Podcast Index categories share one).
    const genreOptions = [...new Map(categories.map((c) => [c.itunesGenreId.toString(), c.name]))].map(
        ([value, label]) => ({ value, label }),
    )
    const hasCountry = country.length >= 2
    const charts = $api.useQuery(
        'get',
        '/api/v1/discover/charts',
        { params: { query: { country, limit: 100, ...(genre ? { genre: Number(genre) } : {}) } } },
        { enabled: hasCountry },
    )

    return (
        <section>
            <div className="flex flex-wrap items-center gap-3 mb-4">
                <label className="text-sm text-muted-foreground" htmlFor="chart-country">
                    {t('discover-country')}
                </label>
                <CustomSelect
                    id="chart-country"
                    options={COUNTRY_OPTIONS}
                    value={country}
                    onChange={setCountry}
                    placeholder={t('discover-country')}
                />
                <label className="text-sm text-muted-foreground" htmlFor="chart-genre">
                    {t('discover-genre')}
                </label>
                <CustomSelect
                    id="chart-genre"
                    options={genreOptions}
                    value={genre}
                    onChange={setGenre}
                    placeholder={t('discover-all-categories')}
                />
            </div>
            {hasCountry ? (
                <ChartTiles loading={charts.isLoading} entries={charts.data ?? []} />
            ) : (
                <p className="text-muted-foreground">{t('discover-charts-country-hint')}</p>
            )}
        </section>
    )
}

export const CategoriesTab: FC = () => {
    const categories = useCategories()
    const navigate = useNavigate()
    const configured = usePodindexConfigured()
    return (
        <section className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {categories.map((c) => (
                <button
                    type="button"
                    key={c.podindexId}
                    className="bg-background rounded-xl py-4 text-left px-4 hover:bg-accent"
                    onClick={() =>
                        navigate(
                            configured === false
                                ? `/discover/charts?${GENRE_PARAM}=${c.itunesGenreId}`
                                : `/discover/trending?${CATEGORY_PARAM}=${c.podindexId}`,
                        )
                    }
                >
                    {c.name}
                </button>
            ))}
        </section>
    )
}
