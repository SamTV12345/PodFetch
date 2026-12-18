import { Ionicons } from '@expo/vector-icons'
import { router, useLocalSearchParams } from 'expo-router'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Alert, ScrollView } from 'react-native'
import { AppText } from '@/components/ui/AppText'
import { Button } from '@/components/ui/Button'
import { ListCard, ListRow } from '@/components/ui/Card'
import { LoadingView } from '@/components/ui/Feedback'
import { Screen, ScreenHeader } from '@/components/ui/Screen'
import { SCREEN_PADDING } from '@/constants/theme'
import { usePodcastSettings } from '@/hooks/usePodcastSettings'
import { useTheme } from '@/hooks/useTheme'
import type { components } from '@/schema'
import { log } from '@/utils/log'
import { DOWNLOAD_QUALITIES, downloadQualityOf } from '@/utils/podcastSettings'

type PodcastSetting = components['schemas']['PodcastSetting']

type FormProps = {
    settings: PodcastSetting
    onSave: (settings: PodcastSetting) => Promise<unknown>
    isSaving: boolean
}

/** One choice of what of a YouTube video is downloaded; nothing is saved until Save. */
const DownloadQualityForm = ({ settings, onSave, isSaving }: FormProps) => {
    const { t } = useTranslation()
    const { colors } = useTheme()
    const [quality, setQuality] = useState(downloadQualityOf(settings.downloadQuality))

    const save = async () => {
        try {
            await onSave({ ...settings, downloadQuality: quality })
            router.back()
        } catch (error) {
            log.error('Could not save the download quality:', error)
            Alert.alert(t('error'), t('download-quality-save-failed'))
        }
    }

    return (
        <ScrollView contentContainerStyle={{ padding: SCREEN_PADDING, gap: 14 }}>
            <AppText variant="display" accessibilityRole="header">
                {t('download-quality')}
            </AppText>
            <AppText tone="muted">{t('download-quality-explanation')}</AppText>
            <ListCard>
                {DOWNLOAD_QUALITIES.map((option) => (
                    <ListRow
                        key={option.value}
                        title={t(option.label)}
                        onPress={() => setQuality(option.value)}
                        chevron={false}
                        trailing={
                            quality === option.value ? (
                                <Ionicons name="checkmark" size={20} color={colors.primary} />
                            ) : undefined
                        }
                    />
                ))}
            </ListCard>
            <Button label={t('save')} onPress={save} loading={isSaving} disabled={isSaving} />
        </ScrollView>
    )
}

/** Admins: choose whether a podcast downloads only the sound of YouTube videos, or the picture too. */
export default function PodcastDownloadScreen() {
    const { id } = useLocalSearchParams()
    const { settings, save, isSaving } = usePodcastSettings(id as string)

    return (
        <Screen>
            <ScreenHeader />
            {settings ? (
                <DownloadQualityForm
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
