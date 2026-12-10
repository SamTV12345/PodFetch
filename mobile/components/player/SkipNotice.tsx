import { useEffect } from 'react'
import { useTranslation } from 'react-i18next'
import { Pressable, StyleSheet, View } from 'react-native'
import { AppText } from '@/components/ui/AppText'
import { radius, type Theme } from '@/constants/theme'
import { useSkipNotice } from '@/hooks/useSkipSegments'
import { useThemedStyles } from '@/hooks/useTheme'
import { formatSegmentLength, isAd } from '@/utils/skipSegments'

/** How long the notice stays. */
const NOTICE_MS = 6000

const makeStyles = ({ colors }: Theme) =>
    StyleSheet.create({
        notice: {
            flexDirection: 'row',
            alignItems: 'center',
            gap: 12,
            paddingVertical: 8,
            paddingLeft: 14,
            paddingRight: 6,
            borderRadius: radius.lg,
            backgroundColor: colors.card,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: colors.border,
        },
        listen: { paddingVertical: 6, paddingHorizontal: 10 },
    })

/** "Skipped an ad (45 s)" with "Listen", over the mini player. */
export const SkipNotice = () => {
    const { t } = useTranslation()
    const styles = useThemedStyles(makeStyles)
    const notice = useSkipNotice((state) => state.notice)
    const dismiss = useSkipNotice((state) => state.dismiss)

    useEffect(() => {
        if (!notice) return
        const timer = setTimeout(dismiss, NOTICE_MS)
        return () => clearTimeout(timer)
    }, [notice, dismiss])

    if (!notice) return null
    const message = t(isAd(notice.segment) ? 'skipped-ad' : 'skipped-segment', {
        length: formatSegmentLength(notice.segment),
    })

    return (
        <View style={styles.notice} accessibilityLiveRegion="polite">
            <AppText variant="caption" tone="default" style={{ flex: 1 }} numberOfLines={1}>
                {message}
            </AppText>
            <Pressable
                accessibilityRole="button"
                onPress={() => {
                    notice.listen()
                    dismiss()
                }}
                hitSlop={6}
                style={styles.listen}
            >
                <AppText variant="bodyStrong" tone="primary" style={{ fontSize: 13 }}>
                    {t('skip-undo')}
                </AppText>
            </Pressable>
        </View>
    )
}
