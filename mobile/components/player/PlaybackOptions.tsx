import { Ionicons } from '@expo/vector-icons'
import { useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'
import { AppText } from '@/components/ui/AppText'
import { ListRow } from '@/components/ui/Card'
import { Sheet } from '@/components/ui/Sheet'
import { radius, type Theme } from '@/constants/theme'
import { minutesUntil, SLEEP_MINUTES, useSleepTimer } from '@/hooks/useSleepTimer'
import { useTheme, useThemedStyles } from '@/hooks/useTheme'
import { useStore } from '@/store/store'
import { nextSpeed } from '@/utils/playbackSpeed'

/** How often the minutes left are refreshed. */
const REFRESH_MS = 15_000

const makeStyles = ({ colors }: Theme) =>
    StyleSheet.create({
        row: { flexDirection: 'row', justifyContent: 'center', gap: 12 },
        pill: {
            flexDirection: 'row',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
            minWidth: 72,
            height: 36,
            paddingHorizontal: 14,
            borderRadius: radius.lg,
            borderWidth: 1,
            borderColor: colors.input,
            backgroundColor: colors.card,
        },
    })

/** The minutes left, refreshed while a timer runs. */
const useMinutesLeft = () => {
    const endsAt = useSleepTimer((state) => state.endsAt)
    const [now, setNow] = useState(Date.now)
    useEffect(() => {
        if (endsAt === null) return
        setNow(Date.now())
        const timer = setInterval(() => setNow(Date.now()), REFRESH_MS)
        return () => clearInterval(timer)
    }, [endsAt])
    return endsAt === null ? null : minutesUntil(endsAt, now)
}

/** Speed and sleep timer of the phone's player. */
export const PlaybackOptions = () => {
    const { t } = useTranslation()
    const { colors } = useTheme()
    const styles = useThemedStyles(makeStyles)
    const speed = useStore((state) => state.playbackRate)
    const setSpeed = useStore((state) => state.setPlaybackRate)
    const start = useSleepTimer((state) => state.start)
    const cancel = useSleepTimer((state) => state.cancel)
    const minutesLeft = useMinutesLeft()
    const [choosing, setChoosing] = useState(false)

    const choose = (action: () => void) => () => {
        action()
        setChoosing(false)
    }

    return (
        <View style={styles.row}>
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={t('playback-speed', { speed })}
                onPress={() => setSpeed(nextSpeed(speed))}
                hitSlop={6}
                style={styles.pill}
            >
                <AppText variant="label">{speed}×</AppText>
            </Pressable>
            <Pressable
                accessibilityRole="button"
                accessibilityLabel={
                    minutesLeft === null ? t('sleep-timer') : t('sleep-timer-running', { minutes: minutesLeft })
                }
                onPress={() => setChoosing(true)}
                hitSlop={6}
                style={[styles.pill, minutesLeft !== null && { borderColor: colors.primary }]}
            >
                <Ionicons
                    name="moon-outline"
                    size={15}
                    color={minutesLeft === null ? colors.foreground : colors.primary}
                />
                <AppText variant="label" tone={minutesLeft === null ? 'default' : 'primary'}>
                    {minutesLeft === null ? t('sleep') : t('minutes-short', { minutes: minutesLeft })}
                </AppText>
            </Pressable>

            <Sheet visible={choosing} onClose={() => setChoosing(false)} title={t('sleep-timer')}>
                <View>
                    {SLEEP_MINUTES.map((minutes) => (
                        <ListRow
                            key={minutes}
                            title={t('minutes-short', { minutes })}
                            chevron={false}
                            onPress={choose(() => start(minutes))}
                        />
                    ))}
                    {minutesLeft !== null && (
                        <ListRow title={t('sleep-timer-off')} chevron={false} destructive onPress={choose(cancel)} />
                    )}
                </View>
            </Sheet>
        </View>
    )
}
