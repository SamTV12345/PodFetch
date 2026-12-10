import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native'
import { DirectorySearch } from '@/components/add-podcast/DirectorySearch'
import { OpmlImport } from '@/components/add-podcast/OpmlImport'
import { RssForm } from '@/components/add-podcast/RssForm'
import { AppText } from '@/components/ui/AppText'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { SCREEN_PADDING } from '@/constants/theme'
import { useTheme } from '@/hooks/useTheme'
import { useStore } from '@/store/store'

type Source = 'itunes' | 'podindex' | 'rss' | 'opml'

export default function AddPodcastScreen() {
    const { t } = useTranslation()
    const { colors } = useTheme()
    const podindexAvailable = useStore((state) => state.serverConfig?.podindexConfigured ?? false)
    const [source, setSource] = useState<Source>('itunes')
    const isDirectory = source === 'itunes' || source === 'podindex'

    return (
        <KeyboardAvoidingView
            style={{ flex: 1, backgroundColor: colors.background }}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
            <View style={{ paddingHorizontal: SCREEN_PADDING, paddingTop: 8, gap: 12 }}>
                <SegmentedControl<Source>
                    value={source}
                    onChange={setSource}
                    segments={[
                        { value: 'itunes', label: 'iTunes', icon: 'logo-apple' },
                        { value: 'podindex', label: 'Podindex', icon: 'search', disabled: !podindexAvailable },
                        { value: 'opml', label: 'OPML', icon: 'document-text-outline' },
                        { value: 'rss', label: 'RSS', icon: 'link' },
                    ]}
                />
                {!podindexAvailable && isDirectory && (
                    <AppText variant="caption" tone="subtle">
                        {t('podindex-not-configured', {
                            defaultValue:
                                'Podindex ist auf diesem Server nicht konfiguriert. Bitte verwende iTunes oder füge einen RSS-Feed hinzu.',
                        })}
                    </AppText>
                )}
            </View>

            <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
                {/* A fresh search per directory: switching tabs drops the other's term and results. */}
                {isDirectory && <DirectorySearch key={source} source={source} />}
                {source === 'rss' && <RssForm />}
                {source === 'opml' && <OpmlImport />}
            </ScrollView>
        </KeyboardAvoidingView>
    )
}

const styles = StyleSheet.create({
    scroll: { paddingHorizontal: SCREEN_PADDING, paddingTop: 16, paddingBottom: 100, gap: 14 },
})
