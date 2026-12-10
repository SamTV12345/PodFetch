import { useMutation } from '@tanstack/react-query'
import * as DocumentPicker from 'expo-document-picker'
// The main export only throws for the legacy API on SDK 54+; downloadManager uses legacy too.
import * as FileSystem from 'expo-file-system/legacy'
import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { Alert } from 'react-native'
import { $api } from '@/client'
import type { DirectorySource } from '@/utils/directory'

/** What can be added: a directory entry, a feed URL or an OPML export. */
export type PodcastToAdd = { source: DirectorySource; id: number } | { source: 'rss'; url: string } | { source: 'opml' }

/**
 * Adds a podcast on the server. Reports success (and goes back) or failure in
 * a dialog; `adding` tells which entry is on its way.
 */
export function useAddPodcast() {
    const { t } = useTranslation()
    const addItunes = $api.useMutation('post', '/api/v1/podcasts/itunes')
    const addPodindex = $api.useMutation('post', '/api/v1/podcasts/podindex')
    const addFeed = $api.useMutation('post', '/api/v1/podcasts/feed')
    const importOpml = $api.useMutation('post', '/api/v1/podcasts/opml')

    const add = useMutation({
        // Resolves false when nothing was added (OPML picker closed).
        mutationFn: async (podcast: PodcastToAdd): Promise<boolean> => {
            switch (podcast.source) {
                case 'itunes':
                case 'podindex': {
                    // userId is a legacy numeric field the server takes from the session.
                    const body = { trackId: podcast.id, userId: 0 }
                    await (podcast.source === 'itunes' ? addItunes : addPodindex).mutateAsync({ body })
                    return true
                }
                case 'rss':
                    await addFeed.mutateAsync({ body: { rssFeedUrl: podcast.url.trim() } })
                    return true
                case 'opml': {
                    const picked = await DocumentPicker.getDocumentAsync({
                        type: ['text/xml', 'application/xml', 'text/x-opml', '*/*'],
                        copyToCacheDirectory: true,
                    })
                    const file = picked.canceled ? undefined : picked.assets?.[0]
                    if (!file) return false
                    await importOpml.mutateAsync({ body: { content: await FileSystem.readAsStringAsync(file.uri) } })
                    return true
                }
            }
        },
        onSuccess: (added, podcast) => {
            if (!added) return
            Alert.alert(
                t('success', { defaultValue: 'Erfolg' }),
                podcast.source === 'opml'
                    ? t('opml-imported', {
                          defaultValue: 'OPML wurde importiert! Die Podcasts werden jetzt hinzugefügt.',
                      })
                    : t('podcast-added', { defaultValue: 'Podcast wurde hinzugefügt!' }),
                [{ text: 'OK', onPress: () => router.back() }],
            )
        },
        onError: (_, podcast) =>
            Alert.alert(
                t('error', { defaultValue: 'Fehler' }),
                podcast.source === 'opml'
                    ? t('opml-import-failed', { defaultValue: 'OPML konnte nicht importiert werden.' })
                    : t('add-podcast-failed', { defaultValue: 'Podcast konnte nicht hinzugefügt werden.' }),
            ),
    })

    return {
        add: (podcast: PodcastToAdd) => add.mutate(podcast),
        isAdding: add.isPending,
        adding: add.isPending ? add.variables : undefined,
    }
}
