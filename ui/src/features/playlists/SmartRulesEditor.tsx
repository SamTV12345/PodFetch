import { Sparkles } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { CustomInput } from '@/components/CustomInput'
import { CustomSelect } from '@/components/CustomSelect'
import { Spinner } from '@/components/Spinner'
import { Switcher } from '@/components/Switcher'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { $api } from '@/lib/http'
import { cn } from '@/lib/utils'
import type { components } from '../../../schema'
import { playlistSummary } from './playlistStats'

export type SmartRules = components['schemas']['SmartPlaylistRules']

/** A new smart playlist: everything unheard, newest first. */
export const DEFAULT_RULES: SmartRules = { unplayedOnly: true, sort: 'newest', limit: 50 }

const PUBLISHED_OPTIONS = ['', '1', '7', '30', '90', '365']
type Sort = NonNullable<SmartRules['sort']>
const SORT_OPTIONS: Sort[] = ['newest', 'oldest', 'shortest', 'longest']

const toggled = (list: string[] | undefined, value: string) =>
    (list ?? []).includes(value) ? (list ?? []).filter((item) => item !== value) : [...(list ?? []), value]

/** Minutes typed into a field: empty for no limit. */
const minutes = (value: string): number | undefined => {
    const parsed = Number.parseInt(value, 10)
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : undefined
}

const Chip = ({ selected, onClick, children }: { selected: boolean; onClick: () => void; children: string }) => (
    <button
        type="button"
        aria-pressed={selected}
        onClick={onClick}
        className={cn(
            'flex h-8 max-w-56 items-center truncate rounded-full border border-input bg-card px-3 text-sm text-foreground transition-colors hover:bg-accent',
            selected && 'border-foreground bg-foreground text-background hover:bg-foreground',
        )}
    >
        <span className="truncate">{children}</span>
    </button>
)

const Field = ({ label, htmlFor, children }: { label: string; htmlFor?: string; children: React.ReactNode }) => (
    <div className="flex flex-col gap-1.5">
        <label htmlFor={htmlFor} className="text-sm font-medium text-foreground">
            {label}
        </label>
        {children}
    </div>
)

/** Which podcasts the rules draw from: by tag, or picked one by one. */
const SourcePicker = ({ rules, onChange }: { rules: SmartRules; onChange: (rules: SmartRules) => void }) => {
    const { t } = useTranslation()
    const tags = $api.useQuery('get', '/api/v1/tags').data ?? []
    const podcasts = $api.useQuery('get', '/api/v1/podcasts').data ?? []
    const all = (rules.tagIds ?? []).length === 0 && (rules.podcastIds ?? []).length === 0

    return (
        <div className="flex flex-col gap-3">
            <span className="text-sm font-medium text-foreground">{t('smart-from')}</span>
            <div className="flex flex-wrap gap-2">
                <Chip selected={all} onClick={() => onChange({ ...rules, tagIds: [], podcastIds: [] })}>
                    {t('smart-all-podcasts')}
                </Chip>
                {tags.map((tag) => (
                    <Chip
                        key={tag.id}
                        selected={(rules.tagIds ?? []).includes(tag.id)}
                        onClick={() => onChange({ ...rules, tagIds: toggled(rules.tagIds, tag.id) })}
                    >
                        {`# ${tag.name}`}
                    </Chip>
                ))}
            </div>
            {podcasts.length > 0 && (
                <details className="rounded-lg border border-border">
                    <summary className="cursor-pointer px-3 py-2 text-sm text-muted-foreground">
                        {t('smart-pick-podcasts', { count: (rules.podcastIds ?? []).length })}
                    </summary>
                    <div className="flex max-h-40 flex-wrap gap-2 overflow-y-auto px-3 pb-3">
                        {podcasts.map((podcast) => (
                            <Chip
                                key={podcast.id}
                                selected={(rules.podcastIds ?? []).includes(podcast.id)}
                                onClick={() =>
                                    onChange({ ...rules, podcastIds: toggled(rules.podcastIds, podcast.id) })
                                }
                            >
                                {podcast.name}
                            </Chip>
                        ))}
                    </div>
                </details>
            )}
        </div>
    )
}

/** What the rules pick right now. */
const Preview = ({ rules }: { rules: SmartRules }) => {
    const { t } = useTranslation()
    const debounced = useDebouncedValue(rules, 300)
    const preview = $api.useQuery('post', '/api/v1/playlist/preview', { body: debounced })
    const items = preview.data ?? []

    return (
        <section
            aria-labelledby="smart-preview"
            className="flex min-h-0 flex-col rounded-xl border border-border bg-muted/40"
        >
            <div className="flex items-baseline justify-between gap-2 border-b border-border px-3.5 py-2.5">
                <h3 id="smart-preview" className="text-sm font-semibold text-foreground">
                    {t('smart-preview')}
                </h3>
                <span className="text-xs text-muted-foreground">
                    {preview.isFetching ? (
                        <Spinner className="h-4 w-4" />
                    ) : items.length > 0 ? (
                        playlistSummary(t, items)
                    ) : null}
                </span>
            </div>
            {preview.isSuccess && items.length === 0 ? (
                <p className="px-3.5 py-6 text-center text-sm text-muted-foreground">{t('smart-preview-empty')}</p>
            ) : (
                <ul aria-label={t('smart-preview')} className="min-h-0 overflow-y-auto">
                    {items.map((item) => (
                        <li
                            key={item.podcastEpisode.id}
                            className="flex items-center gap-3 border-b border-border px-3.5 py-2 last:border-b-0"
                        >
                            <img
                                src={item.podcastEpisode.local_image_url}
                                alt=""
                                className="h-9 w-9 flex-none rounded-md bg-muted object-cover"
                            />
                            <span className="min-w-0 flex-1 truncate text-sm text-foreground">
                                {item.podcastEpisode.name}
                            </span>
                            {item.podcastEpisode.total_time > 0 && (
                                <span className="flex-none text-xs text-muted-foreground">
                                    {t('minutes-short', { count: Math.round(item.podcastEpisode.total_time / 60) })}
                                </span>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    )
}

/** The rules of a smart playlist, with a live preview of what they pick. */
export const SmartRulesEditor = ({ rules, onChange }: { rules: SmartRules; onChange: (rules: SmartRules) => void }) => {
    const { t } = useTranslation()
    const set = (change: Partial<SmartRules>) => onChange({ ...rules, ...change })

    return (
        <div className="grid min-h-0 flex-1 grid-cols-1 gap-5 overflow-y-auto md:h-[26rem] md:flex-none md:grid-cols-[minmax(0,1fr)_minmax(0,22rem)] md:overflow-visible">
            <div className="flex flex-col gap-5 md:overflow-y-auto md:pr-1">
                <SourcePicker rules={rules} onChange={onChange} />

                <div className="flex flex-col gap-3">
                    <div className="flex items-center justify-between gap-4">
                        <label htmlFor="smart-unplayed" className="text-sm text-foreground">
                            {t('smart-unplayed-only')}
                        </label>
                        <Switcher
                            id="smart-unplayed"
                            checked={rules.unplayedOnly === true}
                            onChange={(unplayedOnly) => set({ unplayedOnly })}
                        />
                    </div>
                    <div className="flex items-center justify-between gap-4">
                        <label htmlFor="smart-downloaded" className="text-sm text-foreground">
                            {t('smart-downloaded-only')}
                        </label>
                        <Switcher
                            id="smart-downloaded"
                            checked={rules.downloadedOnly === true}
                            onChange={(downloadedOnly) => set({ downloadedOnly })}
                        />
                    </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                    <Field label={t('smart-min-minutes')} htmlFor="smart-min">
                        <CustomInput
                            id="smart-min"
                            type="number"
                            min={0}
                            inputMode="numeric"
                            className="w-full"
                            placeholder="–"
                            value={rules.minMinutes ?? ''}
                            onChange={(event) => set({ minMinutes: minutes(event.target.value) })}
                        />
                    </Field>
                    <Field label={t('smart-max-minutes')} htmlFor="smart-max">
                        <CustomInput
                            id="smart-max"
                            type="number"
                            min={0}
                            inputMode="numeric"
                            className="w-full"
                            placeholder="–"
                            value={rules.maxMinutes ?? ''}
                            onChange={(event) => set({ maxMinutes: minutes(event.target.value) })}
                        />
                    </Field>
                    <Field label={t('smart-published-within')}>
                        <CustomSelect
                            aria-label={t('smart-published-within')}
                            className="w-full"
                            value={rules.publishedWithinDays ? String(rules.publishedWithinDays) : ''}
                            onChange={(value) => set({ publishedWithinDays: value ? Number(value) : undefined })}
                            options={PUBLISHED_OPTIONS.map((days) => ({
                                value: days,
                                label: days ? t('smart-days', { count: Number(days) }) : t('smart-any-time'),
                            }))}
                        />
                    </Field>
                    <Field label={t('smart-sort')}>
                        <CustomSelect
                            aria-label={t('smart-sort')}
                            className="w-full"
                            value={rules.sort ?? 'newest'}
                            onChange={(value) => set({ sort: value as Sort })}
                            options={SORT_OPTIONS.map((sort) => ({ value: sort, label: t(`smart-sort-${sort}`) }))}
                        />
                    </Field>
                    <Field label={t('smart-limit')} htmlFor="smart-limit">
                        <CustomInput
                            id="smart-limit"
                            type="number"
                            min={1}
                            max={500}
                            inputMode="numeric"
                            className="w-full"
                            value={rules.limit ?? 50}
                            onChange={(event) => set({ limit: minutes(event.target.value) || undefined })}
                        />
                    </Field>
                </div>
            </div>
            <Preview rules={rules} />
        </div>
    )
}

/** The rules in a few words, e.g. "Unheard · up to 30 min · # Tech". */
export const useRulesSummary = (rules: SmartRules | null | undefined) => {
    const { t } = useTranslation()
    const tags = $api.useQuery('get', '/api/v1/tags', {}, { enabled: Boolean(rules?.tagIds?.length) }).data ?? []
    if (!rules) return ''
    const tagNames = tags.filter((tag) => rules.tagIds?.includes(tag.id)).map((tag) => `# ${tag.name}`)
    return [
        rules.unplayedOnly ? t('smart-summary-unplayed') : null,
        rules.downloadedOnly ? t('smart-summary-downloaded') : null,
        rules.minMinutes ? t('smart-summary-min', { count: rules.minMinutes }) : null,
        rules.maxMinutes ? t('smart-summary-max', { count: rules.maxMinutes }) : null,
        rules.publishedWithinDays ? t('smart-days', { count: rules.publishedWithinDays }) : null,
        ...tagNames,
        rules.podcastIds?.length ? t('smart-summary-podcasts', { count: rules.podcastIds.length }) : null,
    ]
        .filter(Boolean)
        .join(' · ')
}

/** Marks a smart playlist and says what it picks. */
export const SmartBadge = ({ rules }: { rules: SmartRules }) => {
    const { t } = useTranslation()
    const summary = useRulesSummary(rules)
    return (
        <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            <span className="flex flex-none items-center gap-1 rounded-full bg-primary/12 px-2 py-0.5 font-medium text-primary">
                <Sparkles size={12} aria-hidden="true" />
                {t('playlist-smart')}
            </span>
            {summary && <span className="truncate">{summary}</span>}
        </span>
    )
}
