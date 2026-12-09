import { useTranslation } from 'react-i18next'
import { Switch } from 'react-native'
import { ListCard, ListRow } from '@/components/ui/Card'
import { Notice } from '@/components/ui/Feedback'
import { useTheme } from '@/hooks/useTheme'
import { useStore } from '@/store/store'
import { Group } from './Group'

export const OfflineSection = () => {
    const { t } = useTranslation()
    const { colors } = useTheme()
    const offlineMode = useStore((state) => state.offlineMode)
    const toggleOfflineMode = useStore((state) => state.toggleOfflineMode)
    const label = t('offline-mode', { defaultValue: 'Offline-Modus' })

    return (
        <Group label={label}>
            <ListCard>
                <ListRow
                    icon={offlineMode ? 'cloud-offline-outline' : 'cloud-done-outline'}
                    iconColor={offlineMode ? colors.primary : undefined}
                    title={label}
                    subtitle={t('offline-mode-description', { defaultValue: 'Nur heruntergeladene Inhalte anzeigen' })}
                    trailing={
                        <Switch
                            value={offlineMode}
                            onValueChange={toggleOfflineMode}
                            trackColor={{ false: colors.input, true: colors.primary }}
                            thumbColor={colors.card}
                            ios_backgroundColor={colors.input}
                            accessibilityLabel={label}
                        />
                    }
                />
            </ListCard>
            {offlineMode && (
                <Notice
                    tone="warning"
                    message={t('offline-mode-active-hint', {
                        defaultValue:
                            'Du siehst nur heruntergeladene Episoden. Wiedergabe-Fortschritt wird lokal gespeichert und bei nächster Verbindung synchronisiert.',
                    })}
                />
            )}
        </Group>
    )
}
