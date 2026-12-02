import { type FC, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { CustomSelect } from '@/components/CustomSelect'
import { useAddPodcast } from '@/features/podcasts/useAddPodcast'
import { $api } from '@/lib/http'
import { FeedTiles } from './FeedTiles'
import { COUNTRY_OPTIONS } from './locales'
import { PodcastTile, TileGrid } from './PodcastTile'
import { useCategories, useMe } from './useDiscoverData'

/** The selected trending category lives in the URL, so the Categories tab can link to it. */
const CATEGORY_PARAM = 'category'

export const ForYouTab: FC = () => {
    const { t } = useTranslation()
    const forYou = $api.useQuery('get', '/api/v1/discover/for-you', { params: { query: { limit: 50 } } })
    return <FeedTiles loading={forYou.isLoading} feeds={forYou.data ?? []} emptyText={t('discover-for-you-empty')} />
}

export const TrendingTab: FC = () => {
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
    const { addFromDirectory } = useAddPodcast()
    const [country, setCountry] = useState(me?.country ?? '')
    const [genre, setGenre] = useState('')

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
                <TileGrid loading={charts.isLoading} empty={(charts.data ?? []).length === 0}>
                    {(charts.data ?? []).map((entry) => (
                        <PodcastTile
                            key={entry.id}
                            title={entry.name}
                            author={entry.artist}
                            image={entry.image}
                            note={entry.genre}
                            onAdd={() =>
                                addFromDirectory('itunes', Number(entry.id), entry.name).catch(() => {
                                    // reported by the HTTP middleware
                                })
                            }
                        />
                    ))}
                </TileGrid>
            ) : (
                <p className="text-muted-foreground">{t('discover-charts-country-hint')}</p>
            )}
        </section>
    )
}

export const CategoriesTab: FC = () => {
    const categories = useCategories()
    const navigate = useNavigate()
    return (
        <section className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
            {categories.map((c) => (
                <button
                    type="button"
                    key={c.podindexId}
                    className="bg-background rounded-xl py-4 text-left px-4 hover:bg-accent"
                    onClick={() => navigate(`/discover/trending?${CATEGORY_PARAM}=${c.podindexId}`)}
                >
                    {c.name}
                </button>
            ))}
        </section>
    )
}
