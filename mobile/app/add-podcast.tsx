import * as DocumentPicker from 'expo-document-picker'
// The main export only throws for the legacy API on SDK 54+; downloadManager uses legacy too.
import * as FileSystem from 'expo-file-system/legacy'
import { useRouter } from 'expo-router'
import { useCallback, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
    ActivityIndicator,
    Alert,
    Image,
    KeyboardAvoidingView,
    Platform,
    ScrollView,
    StyleSheet,
    View,
} from 'react-native'
import { $api } from '@/client'
import { AppText } from '@/components/ui/AppText'
import { Button, IconButton } from '@/components/ui/Button'
import { Card, ListCard } from '@/components/ui/Card'
import { Badge, EmptyState, Notice } from '@/components/ui/Feedback'
import { SegmentedControl } from '@/components/ui/SegmentedControl'
import { TextField } from '@/components/ui/TextField'
import { radius, SCREEN_PADDING } from '@/constants/theme'
import { useTheme } from '@/hooks/useTheme'
import type { components } from '@/schema'
import { useStore } from '@/store/store'

type SearchSource = 'itunes' | 'podindex' | 'rss' | 'opml'

type ItunesResult = components['schemas']['ItunesModel']
type PodindexResult = components['schemas']['Feed']

const AddPodcastScreen = () => {
    const { t } = useTranslation()
    const { colors } = useTheme()
    const router = useRouter()
    const serverConfig = useStore((state) => state.serverConfig)
    const userProfile = useStore((state) => state.userProfile)

    const [activeTab, setActiveTab] = useState<SearchSource>('itunes')
    const [searchQuery, setSearchQuery] = useState('')
    const [rssUrl, setRssUrl] = useState('')
    const [isAdding, setIsAdding] = useState(false)
    const [searchResults, setSearchResults] = useState<ItunesResult[] | PodindexResult[]>([])
    const [addingPodcastId, setAddingPodcastId] = useState<number | null>(null)
    // The query the shown results belong to: "no results" only makes sense after searching.
    const [searchedFor, setSearchedFor] = useState<string | null>(null)

    const podindexAvailable = serverConfig?.podindexConfigured ?? false

    // Search mutation for iTunes (type_of = 0) and Podindex (type_of = 1)
    const searchMutation = $api.useMutation('get', '/api/v1/podcasts/{type_of}/{podcast}/search')

    // Add podcast mutations
    const addItunesMutation = $api.useMutation('post', '/api/v1/podcasts/itunes')
    const addPodindexMutation = $api.useMutation('post', '/api/v1/podcasts/podindex')
    const addRssMutation = $api.useMutation('post', '/api/v1/podcasts/feed')
    const importOpmlMutation = $api.useMutation('post', '/api/v1/podcasts/opml')

    // Search podcasts via iTunes or Podindex
    const handleSearch = useCallback(async () => {
        if (!searchQuery.trim()) return

        setSearchResults([])
        setSearchedFor(null)

        try {
            const typeOf = activeTab === 'itunes' ? 0 : 1
            const data = await searchMutation.mutateAsync({
                params: {
                    path: {
                        type_of: typeOf,
                        podcast: searchQuery.trim(),
                    },
                },
            })

            if (activeTab === 'itunes' && 'results' in data) {
                setSearchResults(data.results as ItunesResult[])
            } else if (activeTab === 'podindex' && 'feeds' in data) {
                setSearchResults(data.feeds as PodindexResult[])
            }
            setSearchedFor(searchQuery.trim())
        } catch (error) {
            console.error('Search error:', error)
            Alert.alert(
                t('error', { defaultValue: 'Fehler' }),
                t('search-failed', { defaultValue: 'Suche fehlgeschlagen. Bitte versuche es erneut.' }),
            )
        }
    }, [searchQuery, activeTab, t, searchMutation])

    // Add podcast from iTunes
    const handleAddFromItunes = useCallback(
        async (podcast: ItunesResult) => {
            if (!podcast.collectionId) return

            setAddingPodcastId(podcast.collectionId)
            setIsAdding(true)

            try {
                await addItunesMutation.mutateAsync({
                    body: {
                        trackId: podcast.collectionId,
                        // userId is a legacy numeric field that the server derives from
                        // the authenticated session; the schema still types it as number,
                        // so we send a placeholder (user ids are now UUID strings).
                        userId: 0,
                    },
                })

                Alert.alert(
                    t('success', { defaultValue: 'Erfolg' }),
                    t('podcast-added', { defaultValue: 'Podcast wurde hinzugefügt!' }),
                    [
                        {
                            text: 'OK',
                            onPress: () => router.back(),
                        },
                    ],
                )
            } catch (error) {
                console.error('Add podcast error:', error)
                Alert.alert(
                    t('error', { defaultValue: 'Fehler' }),
                    t('add-podcast-failed', { defaultValue: 'Podcast konnte nicht hinzugefügt werden.' }),
                )
            } finally {
                setIsAdding(false)
                setAddingPodcastId(null)
            }
        },
        [userProfile, t, router, addItunesMutation],
    )

    // Add podcast from Podindex
    const handleAddFromPodindex = useCallback(
        async (podcast: PodindexResult) => {
            if (!podcast.id) return

            setAddingPodcastId(podcast.id)
            setIsAdding(true)

            try {
                await addPodindexMutation.mutateAsync({
                    body: {
                        trackId: podcast.id,
                        // userId is a legacy numeric field that the server derives from
                        // the authenticated session; the schema still types it as number,
                        // so we send a placeholder (user ids are now UUID strings).
                        userId: 0,
                    },
                })

                Alert.alert(
                    t('success', { defaultValue: 'Erfolg' }),
                    t('podcast-added', { defaultValue: 'Podcast wurde hinzugefügt!' }),
                    [
                        {
                            text: 'OK',
                            onPress: () => router.back(),
                        },
                    ],
                )
            } catch (error) {
                console.error('Add podcast error:', error)
                Alert.alert(
                    t('error', { defaultValue: 'Fehler' }),
                    t('add-podcast-failed', { defaultValue: 'Podcast konnte nicht hinzugefügt werden.' }),
                )
            } finally {
                setIsAdding(false)
                setAddingPodcastId(null)
            }
        },
        [userProfile, t, router, addPodindexMutation],
    )

    // Add podcast from RSS URL
    const handleAddFromRss = useCallback(async () => {
        if (!rssUrl.trim()) {
            Alert.alert(
                t('error', { defaultValue: 'Fehler' }),
                t('rss-url-required', { defaultValue: 'Bitte gib eine RSS-Feed-URL ein.' }),
            )
            return
        }

        setIsAdding(true)

        try {
            await addRssMutation.mutateAsync({
                body: {
                    rssFeedUrl: rssUrl.trim(),
                },
            })

            Alert.alert(
                t('success', { defaultValue: 'Erfolg' }),
                t('podcast-added', { defaultValue: 'Podcast wurde hinzugefügt!' }),
                [
                    {
                        text: 'OK',
                        onPress: () => router.back(),
                    },
                ],
            )
        } catch (error) {
            console.error('Add RSS podcast error:', error)
            Alert.alert(
                t('error', { defaultValue: 'Fehler' }),
                t('add-podcast-failed', { defaultValue: 'Podcast konnte nicht hinzugefügt werden.' }),
            )
        } finally {
            setIsAdding(false)
        }
    }, [rssUrl, t, router, addRssMutation])

    // Import OPML file
    const handleImportOpml = useCallback(async () => {
        try {
            const result = await DocumentPicker.getDocumentAsync({
                type: ['text/xml', 'application/xml', 'text/x-opml', '*/*'],
                copyToCacheDirectory: true,
            })

            if (result.canceled || !result.assets?.[0]) {
                return
            }

            const file = result.assets[0]
            setIsAdding(true)

            // Read file content
            const content = await FileSystem.readAsStringAsync(file.uri)

            await importOpmlMutation.mutateAsync({
                body: {
                    content: content,
                },
            })

            Alert.alert(
                t('success', { defaultValue: 'Erfolg' }),
                t('opml-imported', { defaultValue: 'OPML wurde importiert! Die Podcasts werden jetzt hinzugefügt.' }),
                [
                    {
                        text: 'OK',
                        onPress: () => router.back(),
                    },
                ],
            )
        } catch (error) {
            console.error('OPML import error:', error)
            Alert.alert(
                t('error', { defaultValue: 'Fehler' }),
                t('opml-import-failed', { defaultValue: 'OPML konnte nicht importiert werden.' }),
            )
        } finally {
            setIsAdding(false)
        }
    }, [t, router, importOpmlMutation])

    /** One directory hit: cover, name, author and an add button. */
    const renderResult = (
        key: number | null | undefined,
        image: string,
        title: string | null | undefined,
        subtitle: string | null | undefined,
        genre: string | null | undefined,
        id: number | null | undefined,
        onAdd: () => void,
    ) => (
        <View key={key ?? title ?? image} style={styles.result}>
            <Image source={{ uri: image }} style={[styles.resultCover, { backgroundColor: colors.muted }]} />
            <View style={{ flex: 1, gap: 2 }}>
                <AppText variant="bodyStrong" style={{ fontSize: 14, lineHeight: 19 }} numberOfLines={2}>
                    {title}
                </AppText>
                {subtitle ? (
                    <AppText variant="caption" numberOfLines={1}>
                        {subtitle}
                    </AppText>
                ) : null}
                {genre ? (
                    <View style={{ marginTop: 4 }}>
                        <Badge label={genre} />
                    </View>
                ) : null}
            </View>
            <IconButton
                icon="add"
                variant="primary"
                accessibilityLabel={t('add-podcast-button', { defaultValue: 'Podcast hinzufügen' })}
                onPress={onAdd}
                disabled={isAdding}
                loading={isAdding && addingPodcastId === id}
            />
        </View>
    )

    const switchTab = (tab: SearchSource) => {
        setActiveTab(tab)
        setSearchResults([])
        setSearchedFor(null)
        setSearchQuery('')
        setRssUrl('')
    }

    return (
        <KeyboardAvoidingView
            style={{ flex: 1, backgroundColor: colors.background }}
            behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
            <View style={{ paddingHorizontal: SCREEN_PADDING, paddingTop: 8, gap: 12 }}>
                <SegmentedControl<SearchSource>
                    value={activeTab}
                    onChange={switchTab}
                    segments={[
                        { value: 'itunes', label: 'iTunes', icon: 'logo-apple' },
                        { value: 'podindex', label: 'Podindex', icon: 'search', disabled: !podindexAvailable },
                        { value: 'opml', label: 'OPML', icon: 'document-text-outline' },
                        { value: 'rss', label: 'RSS', icon: 'link' },
                    ]}
                />

                {!podindexAvailable && (activeTab === 'itunes' || activeTab === 'podindex') && (
                    <AppText variant="caption" tone="subtle">
                        {t('podindex-not-configured', {
                            defaultValue:
                                'Podindex ist auf diesem Server nicht konfiguriert. Bitte verwende iTunes oder füge einen RSS-Feed hinzu.',
                        })}
                    </AppText>
                )}
            </View>

            <ScrollView style={{ flex: 1 }} contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
                {/* iTunes / Podindex Search */}
                {(activeTab === 'itunes' || activeTab === 'podindex') && (
                    <>
                        <TextField
                            icon="search"
                            placeholder={t('search-podcast-placeholder', { defaultValue: 'Podcast suchen...' })}
                            value={searchQuery}
                            onChangeText={setSearchQuery}
                            onSubmitEditing={handleSearch}
                            returnKeyType="search"
                            autoCorrect={false}
                            trailing={
                                searchMutation.isPending ? (
                                    <ActivityIndicator size="small" color={colors.primary} />
                                ) : searchQuery.trim() ? (
                                    <IconButton
                                        icon="arrow-forward"
                                        variant="ghost"
                                        size={32}
                                        iconSize={18}
                                        accessibilityLabel={t('search')}
                                        onPress={handleSearch}
                                    />
                                ) : undefined
                            }
                        />

                        {searchResults.length > 0 && (
                            <>
                                <AppText variant="caption">
                                    {t('search-results', {
                                        defaultValue: '{{count}} Ergebnisse',
                                        count: searchResults.length,
                                    })}
                                </AppText>
                                <ListCard>
                                    {activeTab === 'itunes'
                                        ? (searchResults as ItunesResult[]).map((item) =>
                                              renderResult(
                                                  item.collectionId,
                                                  item.artworkUrl100 || item.artworkUrl60 || '',
                                                  item.collectionName || item.trackName,
                                                  item.artistName,
                                                  item.primaryGenreName,
                                                  item.collectionId,
                                                  () => handleAddFromItunes(item),
                                              ),
                                          )
                                        : (searchResults as PodindexResult[]).map((item) =>
                                              renderResult(
                                                  item.id,
                                                  item.artwork || item.image || '',
                                                  item.title,
                                                  item.author || item.ownerName,
                                                  undefined,
                                                  item.id,
                                                  () => handleAddFromPodindex(item),
                                              ),
                                          )}
                                </ListCard>
                            </>
                        )}

                        {!searchMutation.isPending && searchResults.length === 0 && (
                            <EmptyState
                                icon={
                                    searchedFor !== null && searchedFor === searchQuery.trim()
                                        ? 'search-outline'
                                        : activeTab === 'itunes'
                                          ? 'logo-apple'
                                          : 'search'
                                }
                                title={
                                    searchedFor !== null && searchedFor === searchQuery.trim()
                                        ? t('no-results', { defaultValue: 'Keine Ergebnisse gefunden' })
                                        : activeTab === 'itunes'
                                          ? t('itunes-search-hint', {
                                                defaultValue: 'Suche im iTunes Podcast-Verzeichnis',
                                            })
                                          : t('podindex-search-hint', {
                                                defaultValue: 'Suche im Podcast Index Verzeichnis',
                                            })
                                }
                            />
                        )}
                    </>
                )}

                {/* RSS Feed */}
                {activeTab === 'rss' && (
                    <Card style={{ gap: 14 }}>
                        <AppText variant="caption">
                            {t('rss-feed-description', {
                                defaultValue: 'Füge einen Podcast direkt über seine RSS-Feed-URL hinzu.',
                            })}
                        </AppText>
                        <TextField
                            label={t('rss-url-label', { defaultValue: 'RSS-Feed-URL' })}
                            placeholder="https://example.com/podcast/feed.xml"
                            value={rssUrl}
                            onChangeText={setRssUrl}
                            autoCapitalize="none"
                            autoCorrect={false}
                            keyboardType="url"
                        />
                        <Button
                            icon="add"
                            label={t('add-podcast-button', { defaultValue: 'Podcast hinzufügen' })}
                            onPress={handleAddFromRss}
                            disabled={!rssUrl.trim()}
                            loading={isAdding}
                        />
                    </Card>
                )}

                {/* OPML Import */}
                {activeTab === 'opml' && (
                    <>
                        <EmptyState
                            icon="document-text-outline"
                            title={t('opml-select-file', { defaultValue: 'Wähle eine OPML-Datei' })}
                            message={`${t('opml-description', {
                                defaultValue:
                                    'Importiere mehrere Podcasts aus einer OPML-Datei. Diese Dateien können aus anderen Podcast-Apps exportiert werden.',
                            })} ${t('opml-file-types', { defaultValue: 'Unterstützt: .opml, .xml' })}`}
                            action={
                                <Button
                                    block={false}
                                    icon="folder-open-outline"
                                    label={t('select-file', { defaultValue: 'Datei auswählen' })}
                                    onPress={handleImportOpml}
                                    loading={isAdding}
                                />
                            }
                        />
                        <Notice
                            title={t('opml-tip-title', { defaultValue: 'Tipp' })}
                            message={t('opml-tip-content', {
                                defaultValue:
                                    'Die meisten Podcast-Apps bieten eine Export-Funktion für OPML-Dateien an. Suche in den Einstellungen deiner aktuellen App nach "Export" oder "OPML".',
                            })}
                        />
                    </>
                )}
            </ScrollView>
        </KeyboardAvoidingView>
    )
}

const styles = StyleSheet.create({
    scroll: {
        paddingHorizontal: SCREEN_PADDING,
        paddingTop: 16,
        paddingBottom: 100,
        gap: 14,
    },
    result: {
        flexDirection: 'row',
        alignItems: 'center',
        gap: 12,
        padding: 12,
    },
    resultCover: {
        width: 64,
        height: 64,
        borderRadius: radius.md,
    },
})

export default AddPodcastScreen
