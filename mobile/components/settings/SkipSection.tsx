import { useQueryClient } from '@tanstack/react-query'
import { useTranslation } from 'react-i18next'
import { Switch } from 'react-native'
import { $api } from '@/client'
import { ListCard, ListRow } from '@/components/ui/Card'
import { useTheme } from '@/hooks/useTheme'
import { useStore } from '@/store/store'
import type { SkipPreferences } from '@/utils/skipSegments'
import { Group } from './Group'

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

/** Which ads and segments the player jumps over; the same settings as on the web. */
export const SkipSection = () => {
    const { t } = useTranslation()
    const { colors } = useTheme()
    const queryClient = useQueryClient()
    const offline = useStore((state) => state.offlineMode)
    const settings = $api.useQuery('get', SETTINGS, {}, { enabled: !offline })
    const save = $api.useMutation('put', SETTINGS, {
        onSuccess: (saved) => {
            queryClient.setQueryData(['get', SETTINGS, {}], saved)
            // The player reads the preferences with each episode's segments.
            void queryClient.invalidateQueries({ queryKey: ['get', '/api/v1/podcasts/episodes/{id}/sponsorblock'] })
        },
    })

    if (offline || !settings.data) return null
    const preferences: SkipPreferences = { ...settings.data, skipDetectedAds: settings.data.skipDetectedAds ?? true }
    const set = (change: Partial<SkipPreferences>) => save.mutate({ body: { ...preferences, ...change } })

    const toggle = (label: string, value: boolean, onChange: (value: boolean) => void, disabled = false) => (
        <Switch
            value={value}
            disabled={disabled}
            onValueChange={onChange}
            trackColor={{ false: colors.input, true: colors.primary }}
            thumbColor={colors.card}
            ios_backgroundColor={colors.input}
            accessibilityLabel={label}
        />
    )

    return (
        <>
            <Group label={t('skip-title')}>
                <ListCard>
                    <ListRow
                        icon="play-skip-forward-outline"
                        title={t('skip-enabled')}
                        subtitle={t('skip-enabled-hint')}
                        trailing={toggle(t('skip-enabled'), preferences.enabled, (enabled) => set({ enabled }))}
                    />
                    <ListRow
                        icon="megaphone-outline"
                        title={t('skip-detected-ads')}
                        subtitle={t('skip-detected-ads-hint')}
                        disabled={!preferences.enabled}
                        trailing={toggle(
                            t('skip-detected-ads'),
                            preferences.skipDetectedAds === true,
                            (skipDetectedAds) => set({ skipDetectedAds }),
                            !preferences.enabled,
                        )}
                    />
                </ListCard>
            </Group>
            <Group label={t('skip-sponsorblock')}>
                <ListCard>
                    {CATEGORIES.map(({ key, label }) => (
                        <ListRow
                            key={key}
                            title={t(label)}
                            disabled={!preferences.enabled}
                            trailing={toggle(
                                t(label),
                                preferences[key] === true,
                                (checked) => set({ [key]: checked }),
                                !preferences.enabled,
                            )}
                        />
                    ))}
                </ListCard>
            </Group>
        </>
    )
}
