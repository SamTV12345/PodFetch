import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { ActivityIndicator, Alert } from 'react-native'
import { $api } from '@/client'
import { AppText } from '@/components/ui/AppText'
import { IconButton } from '@/components/ui/Button'
import { ListCard } from '@/components/ui/Card'
import { EmptyState } from '@/components/ui/Feedback'
import { TextField } from '@/components/ui/TextField'
import { useAddPodcast } from '@/hooks/useAddPodcast'
import { useTheme } from '@/hooks/useTheme'
import { type DirectorySource, toDirectoryHits } from '@/utils/directory'
import { DirectoryHitRow } from './DirectoryHitRow'

const TYPE_OF: Record<DirectorySource, number> = { itunes: 0, podindex: 1 }

/** Search in the iTunes or Podindex directory and add a hit. Mount with key={source}. */
export const DirectorySearch = ({ source }: { source: DirectorySource }) => {
    const { t } = useTranslation()
    const { colors } = useTheme()
    const [query, setQuery] = useState('')
    const search = $api.useMutation('get', '/api/v1/podcasts/{type_of}/{podcast}/search')
    const { add, isAdding, adding } = useAddPodcast()

    const submit = () => {
        const term = query.trim()
        if (!term) return
        search.mutate(
            { params: { path: { type_of: TYPE_OF[source], podcast: term } } },
            {
                onError: () =>
                    Alert.alert(
                        t('error', { defaultValue: 'Fehler' }),
                        t('search-failed', { defaultValue: 'Suche fehlgeschlagen. Bitte versuche es erneut.' }),
                    ),
            },
        )
    }

    // The results belong to the term searched for; while a new term is typed they no longer apply.
    const searchedFor = search.isSuccess ? search.variables.params.path.podcast : null
    const hits = searchedFor === query.trim() ? toDirectoryHits(source, search.data) : []
    const searched = searchedFor !== null && searchedFor === query.trim()

    return (
        <>
            <TextField
                icon="search"
                placeholder={t('search-podcast-placeholder', { defaultValue: 'Podcast suchen...' })}
                value={query}
                onChangeText={setQuery}
                onSubmitEditing={submit}
                returnKeyType="search"
                autoCorrect={false}
                trailing={
                    search.isPending ? (
                        <ActivityIndicator size="small" color={colors.primary} />
                    ) : query.trim() ? (
                        <IconButton
                            icon="arrow-forward"
                            variant="ghost"
                            size={32}
                            iconSize={18}
                            accessibilityLabel={t('search')}
                            onPress={submit}
                        />
                    ) : undefined
                }
            />

            {hits.length > 0 ? (
                <>
                    <AppText variant="caption">
                        {t('search-results', { defaultValue: '{{count}} Ergebnisse', count: hits.length })}
                    </AppText>
                    <ListCard>
                        {hits.map((hit) => (
                            <DirectoryHitRow
                                key={hit.id}
                                hit={hit}
                                onAdd={() => add({ source, id: hit.id })}
                                disabled={isAdding}
                                loading={adding?.source === source && 'id' in adding && adding.id === hit.id}
                            />
                        ))}
                    </ListCard>
                </>
            ) : (
                !search.isPending && (
                    <EmptyState
                        icon={searched ? 'search-outline' : source === 'itunes' ? 'logo-apple' : 'search'}
                        title={
                            searched
                                ? t('no-results', { defaultValue: 'Keine Ergebnisse gefunden' })
                                : source === 'itunes'
                                  ? t('itunes-search-hint', { defaultValue: 'Suche im iTunes Podcast-Verzeichnis' })
                                  : t('podindex-search-hint', { defaultValue: 'Suche im Podcast Index Verzeichnis' })
                        }
                    />
                )
            )}
        </>
    )
}
