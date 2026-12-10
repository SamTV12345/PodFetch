import type { ReactNode } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { PageHeader } from '@/components/PageHeader'
import { $api } from '@/lib/http'
import type { components } from '../../../schema'
import { formatDuration } from './format'

type Stats = components['schemas']['StatsOverview']

const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday']

const Tile = ({ label, value }: { label: string; value: ReactNode }) => (
    <div className="rounded-xl border border-border bg-card p-4">
        <p className="text-xs text-muted-foreground">{label}</p>
        <p className="mt-2 text-2xl font-semibold text-foreground sm:text-3xl">{value}</p>
    </div>
)

const Panel = ({
    title,
    empty,
    loading,
    children,
}: {
    title: string
    empty: boolean
    loading: boolean
    children: ReactNode
}) => {
    const { t } = useTranslation()
    return (
        <section className="rounded-xl border border-border bg-card p-5">
            <h2 className="mb-4 text-lg font-semibold text-foreground">{title}</h2>
            {loading && <p className="text-sm text-muted-foreground">{t('loading')}</p>}
            {!loading && empty && <p className="text-sm text-muted-foreground">{t('stats-no-data')}</p>}
            <div className="flex flex-col gap-3">{children}</div>
        </section>
    )
}

const DateField = ({ label, value, onChange }: { label: string; value: string; onChange: (value: string) => void }) => (
    <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
        {label}
        <input
            type="date"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            className="date-input h-10 w-full min-w-0 rounded-lg border border-input bg-card px-3 text-sm text-foreground focus:outline-none focus:ring-2 focus:ring-ring"
        />
    </label>
)

const TopPodcasts = ({ podcasts }: { podcasts: Stats['topPodcasts'] }) => {
    const { t } = useTranslation()
    return podcasts.map((podcast) => (
        <div key={podcast.podcastId} className="flex items-center gap-3 rounded-lg border border-border p-3">
            <img src={podcast.imageUrl} alt="" className="h-12 w-12 rounded-md object-cover bg-muted" />
            <div className="min-w-0 flex-1">
                <p className="line-clamp-1 text-sm font-medium text-foreground">{podcast.podcastName}</p>
                <p className="text-xs text-muted-foreground">
                    {t('stats-listened-episodes')}: {podcast.listenedEpisodes}
                </p>
            </div>
            <p className="text-xs font-medium text-foreground">{formatDuration(podcast.listenedSeconds)}</p>
        </div>
    ))
}

const WeekdayActivity = ({ weekdays }: { weekdays: Stats['activeWeekdays'] }) => {
    const { t } = useTranslation()
    const busiest = Math.max(1, ...weekdays.map((day) => day.listenedSeconds))
    return weekdays.map((day) => (
        <div key={day.dayIndex} className="grid grid-cols-[88px_1fr_auto] items-center gap-3">
            <span className="text-xs text-muted-foreground">
                {WEEKDAYS.includes(day.weekday) ? t(`weekday-${day.weekday}`) : day.weekday}
            </span>
            <div className="h-2 rounded-full bg-border overflow-hidden">
                <div
                    className="h-full rounded-full bg-primary"
                    style={{ width: `${Math.max(4, (day.listenedSeconds / busiest) * 100)}%` }}
                />
            </div>
            <span className="text-xs text-foreground">{formatDuration(day.listenedSeconds)}</span>
        </div>
    ))
}

export const StatisticsPage = () => {
    const { t } = useTranslation()
    const [from, setFrom] = useState('')
    const [to, setTo] = useState('')
    const stats = $api.useQuery('get', '/api/v1/stats/overview', {
        params: { query: { from: from || undefined, to: to || undefined } },
    })
    const data = stats.data
    const topPodcasts = data?.topPodcasts ?? []
    const weekdays = data?.activeWeekdays ?? []

    return (
        <div className="pb-20">
            <PageHeader
                title={t('stats-title')}
                description={t('stats-subtitle')}
                actions={
                    <div className="grid grid-cols-2 gap-3">
                        <DateField label={t('stats-from')} value={from} onChange={setFrom} />
                        <DateField label={t('stats-to')} value={to} onChange={setTo} />
                    </div>
                }
            />
            <div className="grid grid-cols-2 xl:grid-cols-4 gap-3 sm:gap-4 mb-8">
                <Tile label={t('stats-listened-podcasts')} value={data?.listenedPodcasts ?? 0} />
                <Tile label={t('stats-listened-episodes')} value={data?.listenedEpisodes ?? 0} />
                <Tile label={t('stats-total-listening-time')} value={formatDuration(data?.totalListenedSeconds ?? 0)} />
                <Tile label={t('stats-active-days')} value={weekdays.filter((day) => day.listenedSeconds > 0).length} />
            </div>

            {stats.isError && (
                <div className="mb-6 rounded-lg border border-destructive bg-destructive/10 px-4 py-3 text-sm text-destructive">
                    {t('error-occured')}
                </div>
            )}

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-6">
                <Panel title={t('stats-top-podcasts')} loading={stats.isPending} empty={topPodcasts.length === 0}>
                    <TopPodcasts podcasts={topPodcasts} />
                </Panel>
                <Panel title={t('stats-weekday-activity')} loading={stats.isPending} empty={weekdays.length === 0}>
                    <WeekdayActivity weekdays={weekdays} />
                </Panel>
            </div>
        </div>
    )
}
