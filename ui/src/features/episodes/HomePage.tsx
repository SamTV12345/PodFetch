import { ListPlus } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Link } from 'react-router-dom'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { Heading1 } from '@/components/Heading1'
import { Heading2 } from '@/components/Heading2'
import { ListCard } from '@/components/Panel'
import { LoadingPodcastCard } from '@/components/ui/LoadingPodcastCard'
import { useCurrentUser } from '@/features/auth/useCurrentUser'
import { $api } from '@/lib/http'
import { placeholderKeys } from '@/lib/placeholderKeys'
import { useContinueListening } from './api'
import { ContinueCard } from './ContinueCard'
import { EpisodeCard } from './EpisodeCard'
import { EpisodeTriageRow } from './EpisodeTriageRow'
import { isInProgress } from './progress'
import { useTriage } from './useTriage'

const NEW_EPISODES = 10
const UP_NEXT = 3

/** Morning until noon, afternoon until six, evening after that. */
export const greetingKey = (hour: number) =>
    hour < 5
        ? 'greeting-evening'
        : hour < 12
          ? 'greeting-morning'
          : hour < 18
            ? 'greeting-afternoon'
            : 'greeting-evening'

const ContinueListening = () => {
    const { t } = useTranslation()
    const started = useContinueListening()
    // The card shows how far the listener got, which takes a length in the history.
    const inProgress = started.data?.pages.flat().filter((item) => isInProgress(item.episode)) ?? []

    if (started.isSuccess && inProgress.length === 0 && !started.hasNextPage) return null

    return (
        <section aria-labelledby="home-continue" className="flex flex-col gap-3.5">
            <Heading2 id="home-continue">{t('continue-listening')}</Heading2>
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {started.isPending
                    ? placeholderKeys(3).map((key) => <div key={key} className="h-24 rounded-xl bg-muted" />)
                    : inProgress.map((item) => (
                          <ContinueCard
                              key={item.podcastEpisode.episode_id}
                              podcast={item.podcast}
                              podcastEpisode={item.podcastEpisode}
                              history={item.episode}
                          />
                      ))}
            </div>
            {started.hasNextPage && (
                <CustomButtonSecondary
                    className="self-start"
                    disabled={started.isFetchingNextPage}
                    onClick={() => started.fetchNextPage()}
                >
                    {t('show-more')}
                </CustomButtonSecondary>
            )}
        </section>
    )
}

const NewEpisodes = () => {
    const { t } = useTranslation()
    const timeline = $api.useQuery('get', '/api/v1/podcasts/timeline', {
        params: { query: { favoredOnly: false, notListened: false, favoredEpisodes: false } },
    })

    return (
        <section aria-labelledby="home-new" className="flex flex-col gap-3.5">
            <div className="flex items-baseline gap-3">
                <Heading2 id="home-new">{t('latest-episodes')}</Heading2>
                <Link
                    className="text-sm text-foreground underline underline-offset-2 hover:text-primary"
                    to="/timeline"
                >
                    {t('see-all')}
                </Link>
            </div>
            <div className="grid grid-cols-2 gap-4.5 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
                {timeline.isPending
                    ? placeholderKeys(5).map((key) => <LoadingPodcastCard key={key} />)
                    : timeline.data?.data
                          .slice(0, NEW_EPISODES)
                          .map((episode) => (
                              <EpisodeCard
                                  key={episode.podcast_episode.episode_id}
                                  podcast={episode.podcast}
                                  podcastEpisode={episode.podcast_episode}
                                  podcastHistory={episode.history}
                              />
                          ))}
            </div>
        </section>
    )
}

const UpNext = () => {
    const { t } = useTranslation()
    const waiting = $api.useQuery('get', '/api/v1/episodes/waiting-list')
    const triage = useTriage('waiting-list')
    const items = waiting.data ?? []

    return (
        <section aria-labelledby="home-up-next" className="flex flex-col gap-3.5">
            <div className="flex items-baseline gap-3">
                <Heading2 id="home-up-next">{t('waiting-list')}</Heading2>
                {items.length > 0 && (
                    <Link
                        className="text-sm text-foreground underline underline-offset-2 hover:text-primary"
                        to="/waiting-list"
                    >
                        {t('see-all')}
                    </Link>
                )}
            </div>
            {waiting.isSuccess && items.length === 0 ? (
                <div className="flex flex-col items-start gap-5 rounded-xl border border-dashed border-input bg-card p-7 sm:flex-row sm:items-center">
                    <span className="grid h-12 w-12 flex-none place-items-center rounded-xl bg-muted text-muted-foreground">
                        <ListPlus size={22} aria-hidden="true" />
                    </span>
                    <span className="flex-1">
                        <span className="block text-[0.9375rem] font-semibold text-foreground">
                            {t('up-next-empty-title')}
                        </span>
                        <span className="block text-sm text-muted-foreground">{t('up-next-empty-body')}</span>
                    </span>
                    <Link
                        to="/inbox"
                        className="flex h-10 items-center rounded-lg border border-input px-4 text-sm text-foreground transition-colors hover:bg-accent"
                    >
                        {t('open-inbox')}
                    </Link>
                </div>
            ) : (
                <ListCard>
                    {items.slice(0, UP_NEXT).map((item) => (
                        <EpisodeTriageRow
                            key={item.podcastEpisode.id}
                            item={item}
                            onArchive={() => triage.mutate({ item, status: 'archived' })}
                            onDismiss={() => triage.mutate({ item, status: 'dismissed' })}
                        />
                    ))}
                </ListCard>
            )}
        </section>
    )
}

export const Homepage = () => {
    const { t } = useTranslation()
    const user = useCurrentUser().data

    return (
        <div className="flex flex-col gap-9">
            <Heading1>{t(greetingKey(new Date().getHours()), { name: user?.username ?? '' })}</Heading1>
            <ContinueListening />
            <NewEpisodes />
            <UpNext />
        </div>
    )
}
