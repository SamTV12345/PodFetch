import { useTranslation } from 'react-i18next'
import { Button } from '@/components/ui/Button'
import { EmptyState, Notice } from '@/components/ui/Feedback'
import { useAddPodcast } from '@/hooks/useAddPodcast'

export const OpmlImport = () => {
    const { t } = useTranslation()
    const { add, isAdding } = useAddPodcast()

    return (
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
                        onPress={() => add({ source: 'opml' })}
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
    )
}
