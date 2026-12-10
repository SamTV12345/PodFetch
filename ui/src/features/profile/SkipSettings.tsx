import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Loading } from '@/components/Loading'
import { Switcher } from '@/components/Switcher'
import type { SkipPreferences } from '@/features/player/skipSegments'
import { $api } from '@/lib/http'
import { getKey } from '@/lib/queryKeys'

const SETTINGS = '/api/v1/settings/sponsorblock'

/** SponsorBlock's categories a user can skip, with their labels. */
const CATEGORIES: ReadonlyArray<{ key: keyof SkipPreferences; label: string }> = [
    { key: 'skipSponsor', label: 'skip-category-sponsor' },
    { key: 'skipSelfpromo', label: 'skip-category-selfpromo' },
    { key: 'skipInteraction', label: 'skip-category-interaction' },
    { key: 'skipIntro', label: 'skip-category-intro' },
    { key: 'skipOutro', label: 'skip-category-outro' },
    { key: 'skipPreview', label: 'skip-category-preview' },
    { key: 'skipFiller', label: 'skip-category-filler' },
    { key: 'skipMusicOfftopic', label: 'skip-category-music-offtopic' },
]

const Row = ({
    label,
    hint,
    checked,
    disabled,
    onChange,
}: {
    label: string
    hint?: string
    checked: boolean
    disabled?: boolean
    onChange: (checked: boolean) => void
}) => (
    <div className="flex items-start justify-between gap-4 py-2">
        <div className="flex min-w-0 flex-col">
            <span className="text-sm text-foreground">{label}</span>
            {hint && <span className="text-xs text-muted-foreground">{hint}</span>}
        </div>
        <Switcher checked={checked} disabled={disabled} onChange={onChange} aria-label={label} />
    </div>
)

/** Which ads and segments the player jumps over. */
export const SkipSettings = () => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()
    const settings = $api.useQuery('get', SETTINGS)
    const save = $api.useMutation('put', SETTINGS, {
        onSuccess: (saved) => {
            queryClient.setQueryData(getKey(SETTINGS), saved)
            // The player reads the preferences with each episode's segments.
            void queryClient.invalidateQueries({ queryKey: getKey('/api/v1/podcasts/episodes/{id}/sponsorblock') })
        },
    })

    if (!settings.data) {
        return <Loading />
    }
    const preferences: SkipPreferences = { ...settings.data, skipDetectedAds: settings.data.skipDetectedAds ?? true }
    const set = (change: Partial<SkipPreferences>) => save.mutate({ body: { ...preferences, ...change } })

    return (
        <div className="flex flex-col">
            <Row
                label={t('skip-enabled')}
                hint={t('skip-enabled-hint')}
                checked={preferences.enabled}
                onChange={(enabled) => set({ enabled })}
            />
            <Row
                label={t('skip-detected-ads')}
                hint={t('skip-detected-ads-hint')}
                checked={preferences.skipDetectedAds === true}
                disabled={!preferences.enabled}
                onChange={(skipDetectedAds) => set({ skipDetectedAds })}
            />
            <h3 className="mt-4 mb-1 text-xs font-medium uppercase tracking-wider text-muted-foreground">
                {t('skip-sponsorblock')}
            </h3>
            <p className="mb-1 text-xs text-muted-foreground">{t('skip-sponsorblock-hint')}</p>
            {CATEGORIES.map(({ key, label }) => (
                <Row
                    key={key}
                    label={t(label)}
                    checked={preferences[key] === true}
                    disabled={!preferences.enabled}
                    onChange={(checked) => set({ [key]: checked })}
                />
            ))}
        </div>
    )
}
