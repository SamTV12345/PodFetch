import { type FormEvent, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { useAddPodcast } from './useAddPodcast'

const isFeedUrl = (value: string) => /^https?:\/\/[^ "]+$/.test(value.trim())

export const FeedURLComponent = () => {
    const { t } = useTranslation()
    const { addByFeedUrl } = useAddPodcast()
    const [feedUrl, setFeedUrl] = useState('')

    const submit = (event: FormEvent) => {
        event.preventDefault()
        addByFeedUrl(feedUrl.trim()).catch(() => {
            // reported by the HTTP middleware
        })
    }

    return (
        <form className="flex flex-col gap-2" onSubmit={submit}>
            <div className="flex items-center gap-4">
                <input
                    type="url"
                    aria-label={t('rss-feed-url')}
                    placeholder={t('rss-feed-url')}
                    value={feedUrl}
                    onChange={(event) => setFeedUrl(event.target.value)}
                    className="bg-field border border-input w-full px-4 py-2 rounded-lg text-sm text-foreground placeholder:text-subtle-foreground"
                />
                <CustomButtonPrimary disabled={!isFeedUrl(feedUrl)} type="submit">
                    {t('add')}
                </CustomButtonPrimary>
            </div>
            <p className="text-xs text-muted-foreground">{t('feed-url-youtube-hint')}</p>
        </form>
    )
}
