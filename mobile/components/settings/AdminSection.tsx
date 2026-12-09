import type { Ionicons } from '@expo/vector-icons'
import { type Href, router } from 'expo-router'
import type { ComponentProps } from 'react'
import { useTranslation } from 'react-i18next'
import { ListCard, ListRow } from '@/components/ui/Card'
import { Notice } from '@/components/ui/Feedback'
import { useStore } from '@/store/store'
import { Group } from './Group'

type Entry = { icon: ComponentProps<typeof Ionicons>['name']; title: string; subtitle: string; href: Href }

/** Admin screens; they need the server, so they are off in offline mode. */
export const AdminSection = () => {
    const { t } = useTranslation()
    const offlineMode = useStore((state) => state.offlineMode)

    const entries: Entry[] = [
        {
            icon: 'add-circle-outline',
            title: t('add-podcast', { defaultValue: 'Podcast hinzufügen' }),
            subtitle: t('add-podcast-description', { defaultValue: 'Suche oder importiere neue Podcasts' }),
            href: '/add-podcast',
        },
        {
            icon: 'mic-outline',
            title: t('manage-podcasts', { defaultValue: 'Podcasts verwalten' }),
            subtitle: t('manage-podcasts-description', { defaultValue: 'Podcasts verwalten und aktualisieren' }),
            href: '/managePodcasts',
        },
        {
            icon: 'people-outline',
            title: t('manage-users', { defaultValue: 'Benutzer verwalten' }),
            subtitle: t('manage-users-description', { defaultValue: 'Alle Benutzer anzeigen und verwalten' }),
            href: '/users',
        },
        {
            icon: 'mail-outline',
            title: t('manage-invites', { defaultValue: 'Einladungen verwalten' }),
            subtitle: t('manage-invites-description', {
                defaultValue: 'Neue Benutzer einladen und Einladungen verwalten',
            }),
            href: '/invites',
        },
    ]

    return (
        <Group label={t('admin-functions', { defaultValue: 'Administrator-Funktionen' })}>
            {offlineMode && (
                <Notice
                    tone="warning"
                    message={t('admin-offline-warning', {
                        defaultValue:
                            'Im Offline-Modus sind Admin-Funktionen nicht verfügbar. Bitte verbinde dich mit dem Server.',
                    })}
                />
            )}
            <ListCard>
                {entries.map((entry) => (
                    <ListRow
                        key={String(entry.href)}
                        icon={entry.icon}
                        title={entry.title}
                        subtitle={entry.subtitle}
                        onPress={() => router.push(entry.href)}
                        disabled={offlineMode}
                    />
                ))}
            </ListCard>
        </Group>
    )
}
