import type { FC } from 'react'
import { useForm } from 'react-hook-form'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { useAddPodcast } from './useAddPodcast'

type FeedURLFormData = {
    feedUrl: string
}

export const FeedURLComponent: FC = () => {
    const { t } = useTranslation()
    const { addByFeedUrl } = useAddPodcast()

    const {
        register,
        handleSubmit,
        formState: { isDirty, isValid },
    } = useForm<FeedURLFormData>({
        defaultValues: {
            feedUrl: '',
        },
    })

    const onSubmit = (data: FeedURLFormData) => {
        addByFeedUrl(data.feedUrl).catch(() => {
            // reported by the HTTP middleware
        })
    }

    return (
        <form className="flex items-center gap-4" onSubmit={handleSubmit(onSubmit)}>
            <input
                {...register('feedUrl', {
                    pattern: /^(http|https):\/\/[^ "]+$/,
                })}
                placeholder={t('rss-feed-url')}
                className={
                    'ui-input-surface w-full px-4 py-2 rounded-lg text-sm ui-input-text placeholder:ui-input-text-disabled'
                }
            />

            <CustomButtonPrimary disabled={!isDirty || !isValid} type="submit">
                {t('add')}
            </CustomButtonPrimary>
        </form>
    )
}
