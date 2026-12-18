import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, ScrollView } from 'react-native'
import { AppText } from '@/components/ui/AppText'
import { Button } from '@/components/ui/Button'
import { LoadingView } from '@/components/ui/Feedback'
import { Screen, ScreenHeader } from '@/components/ui/Screen'
import { TextField } from '@/components/ui/TextField'
import { SCREEN_PADDING } from '@/constants/theme'
import { usePodcastDurationLimits } from '@/hooks/usePodcastDurationLimits'
import type { components } from '@/schema'
import { limitsContradict, minutesToSeconds, secondsToMinutes } from '@/utils/durationLimit'
import { log } from '@/utils/log'

type PodcastSetting = components['schemas']['PodcastSetting']

type FormProps = {
    settings: PodcastSetting
    onSave: (settings: PodcastSetting) => Promise<unknown>
    isSaving: boolean
}

/** The two limits as text in minutes; nothing is saved until Save. */
const DurationForm = ({ settings, onSave, isSaving }: FormProps) => {
    const { t } = useTranslation()
    const [minimum, setMinimum] = useState(secondsToMinutes(settings.minDurationSeconds))
    const [maximum, setMaximum] = useState(secondsToMinutes(settings.maxDurationSeconds))
    const minDurationSeconds = minutesToSeconds(minimum)
    const maxDurationSeconds = minutesToSeconds(maximum)
    const contradicting = limitsContradict(minDurationSeconds, maxDurationSeconds)

    const save = async () => {
        try {
            await onSave({ ...settings, minDurationSeconds, maxDurationSeconds })
            router.back()
        } catch (error) {
            log.error('Could not save the duration limits:', error)
            Alert.alert(t('error'), t('duration-limits-save-failed'))
        }
    }

    return (
        <ScrollView contentContainerStyle={{ padding: SCREEN_PADDING, gap: 14 }} keyboardShouldPersistTaps="handled">
            <AppText variant="display" accessibilityRole="header">
                {t('episode-length')}
            </AppText>
            <AppText tone="muted">{t('episode-length-hint')}</AppText>
            <TextField
                label={t('min-duration')}
                placeholder={t('no-limit')}
                keyboardType="number-pad"
                value={minimum}
                onChangeText={setMinimum}
            />
            <TextField
                label={t('max-duration')}
                placeholder={t('no-limit')}
                keyboardType="number-pad"
                value={maximum}
                onChangeText={setMaximum}
                error={contradicting ? t('duration-limits-invalid') : null}
            />
            <Button label={t('save')} onPress={save} loading={isSaving} disabled={isSaving || contradicting} />
        </ScrollView>
    )
}

/** Admins: hide a podcast's episodes that are too short or too long, such as a YouTube channel's Shorts. */
export default function PodcastDurationScreen() {
    const { id } = useLocalSearchParams()
    const { settings, save, isSaving } = usePodcastDurationLimits(id as string)

    return (
        <Screen>
            <ScreenHeader />
            {settings ? (
                <DurationForm
                    settings={settings}
                    onSave={(body) => save({ body, params: { path: { id: id as string } } })}
                    isSaving={isSaving}
                />
            ) : (
                <LoadingView />
            )}
        </Screen>
    )
}
