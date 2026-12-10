import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { AppText } from '@/components/ui/AppText'
import { Button } from '@/components/ui/Button'
import { Card } from '@/components/ui/Card'
import { TextField } from '@/components/ui/TextField'
import { useAddPodcast } from '@/hooks/useAddPodcast'

export const RssForm = () => {
    const { t } = useTranslation()
    const [url, setUrl] = useState('')
    const { add, isAdding } = useAddPodcast()

    return (
        <Card style={{ gap: 14 }}>
            <AppText variant="caption">
                {t('rss-feed-description', {
                    defaultValue: 'Füge einen Podcast direkt über seine RSS-Feed-URL hinzu.',
                })}
            </AppText>
            <TextField
                label={t('rss-url-label', { defaultValue: 'RSS-Feed-URL' })}
                placeholder="https://example.com/podcast/feed.xml"
                value={url}
                onChangeText={setUrl}
                autoCapitalize="none"
                autoCorrect={false}
                keyboardType="url"
            />
            <Button
                icon="add"
                label={t('add-podcast-button', { defaultValue: 'Podcast hinzufügen' })}
                onPress={() => add({ source: 'rss', url })}
                disabled={!url.trim()}
                loading={isAdding}
            />
        </Card>
    )
}
