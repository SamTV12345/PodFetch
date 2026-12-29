import { Ionicons } from '@expo/vector-icons'
import { usePathname } from 'expo-router'
import { TabList, TabSlot, Tabs, TabTrigger } from 'expo-router/ui'
import type { ComponentProps } from 'react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { MiniPlayer } from '@/components/AudioPlayer'
import { AppText } from '@/components/ui/AppText'
import { useTheme } from '@/hooks/useTheme'
import { useInboxCount } from '@/hooks/useTriage'
import { useStore } from '@/store/store'

type IconName = ComponentProps<typeof Ionicons>['name']

const TABS: readonly {
    name: string
    href: '/(tabs)' | '/(tabs)/queue' | '/(tabs)/inbox' | '/(tabs)/downloads' | '/(tabs)/settings'
    path: string
    icon: IconName
    activeIcon: IconName
    label: string
}[] = [
    { name: 'home', href: '/(tabs)', path: '/', icon: 'home-outline', activeIcon: 'home', label: 'home' },
    {
        name: 'queue',
        href: '/(tabs)/queue',
        path: '/queue',
        icon: 'list-outline',
        activeIcon: 'list',
        label: 'waiting-list',
    },
    {
        name: 'inbox',
        href: '/(tabs)/inbox',
        path: '/inbox',
        icon: 'mail-outline',
        activeIcon: 'mail',
        label: 'inbox',
    },
    {
        name: 'downloads',
        href: '/(tabs)/downloads',
        path: '/downloads',
        icon: 'arrow-down-circle-outline',
        activeIcon: 'arrow-down-circle',
        label: 'downloads',
    },
    {
        name: 'settings',
        href: '/(tabs)/settings',
        path: '/settings',
        icon: 'settings-outline',
        activeIcon: 'settings',
        label: 'settings',
    },
]

export default function TabLayout() {
    const { t } = useTranslation()
    const { colors } = useTheme()
    const pathname = usePathname()
    const insets = useSafeAreaInsets()
    const hasEpisode = useStore((state) => !!state.podcastEpisodeRecord)
    const inboxCount = useInboxCount()
    const [tabBarHeight, setTabBarHeight] = useState(64)

    return (
        <Tabs>
            <TabSlot />

            {hasEpisode && (
                <View pointerEvents="box-none" style={[styles.miniPlayer, { bottom: tabBarHeight + 8 }]}>
                    <MiniPlayer />
                </View>
            )}

            {/* Like the web's mobile nav: muted icons, the current tab in ink and semibold. */}
            <TabList
                onLayout={(e) => {
                    const h = e.nativeEvent.layout.height
                    if (h && h !== tabBarHeight) setTabBarHeight(h)
                }}
                style={[
                    styles.tabList,
                    {
                        backgroundColor: colors.background,
                        borderTopColor: colors.border,
                        paddingBottom: Math.max(insets.bottom, 6),
                    },
                ]}
            >
                {TABS.map((tab) => {
                    const active = pathname === tab.path
                    const count = tab.name === 'inbox' ? inboxCount : 0
                    const color = active ? colors.foreground : colors.mutedForeground
                    return (
                        <TabTrigger
                            key={tab.name}
                            name={tab.name}
                            href={tab.href}
                            style={styles.trigger}
                            accessibilityLabel={count > 0 ? t('inbox-count', { count }) : t(tab.label)}
                        >
                            <Ionicons name={active ? tab.activeIcon : tab.icon} size={22} color={color} />
                            {count > 0 && (
                                <View style={[styles.count, { backgroundColor: colors.primary }]}>
                                    <AppText
                                        variant="captionStrong"
                                        style={{ color: colors.primaryForeground, fontSize: 10, lineHeight: 13 }}
                                    >
                                        {count > 99 ? '99+' : count}
                                    </AppText>
                                </View>
                            )}
                            <AppText
                                variant={active ? 'captionStrong' : 'caption'}
                                style={{ color, fontSize: 11, lineHeight: 14, marginTop: 3 }}
                            >
                                {t(tab.label)}
                            </AppText>
                        </TabTrigger>
                    )
                })}
            </TabList>
        </Tabs>
    )
}

const styles = StyleSheet.create({
    miniPlayer: {
        position: 'absolute',
        left: 8,
        right: 8,
        zIndex: 999,
        elevation: 20,
    },
    tabList: {
        position: 'absolute',
        left: 0,
        right: 0,
        bottom: 0,
        width: '100%',
        paddingTop: 6,
        paddingHorizontal: 12,
        borderTopWidth: StyleSheet.hairlineWidth,
    },
    // On the icon's upper right corner.
    count: {
        position: 'absolute',
        top: 0,
        left: '50%',
        marginLeft: 6,
        minWidth: 17,
        paddingHorizontal: 4,
        paddingVertical: 1,
        borderRadius: 9,
        alignItems: 'center',
    },
    trigger: {
        flex: 1,
        alignItems: 'center',
        justifyContent: 'center',
        flexDirection: 'column',
        paddingVertical: 4,
    },
})
