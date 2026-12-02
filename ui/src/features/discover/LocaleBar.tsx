import { useQueryClient } from '@tanstack/react-query'
import { type FC, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomSelect } from '@/components/CustomSelect'
import { $api } from '@/lib/http'
import { getKey } from '@/lib/queryKeys'
import { COUNTRY_OPTIONS, LANGUAGE_OPTIONS } from './locales'
import { useMe } from './useDiscoverData'

/** The user's country and language, which tune "For you" and "Trending". */
export const LocaleBar: FC = () => {
    const me = useMe()
    // Keyed by the saved values: after a save the draft starts from them again.
    return (
        <LocaleForm key={`${me?.country}-${me?.language}`} country={me?.country ?? ''} language={me?.language ?? ''} />
    )
}

const LocaleForm: FC<{ country: string; language: string }> = (saved) => {
    const { t } = useTranslation()
    const queryClient = useQueryClient()
    const [country, setCountry] = useState(saved.country)
    const [language, setLanguage] = useState(saved.language)
    const updateLocale = $api.useMutation('put', '/api/v1/users/me/locale')

    const save = async () => {
        await updateLocale.mutateAsync({ body: { country: country || null, language: language || null } })
        await Promise.all(
            [
                getKey('/api/v1/users/{username}'),
                getKey('/api/v1/discover/for-you'),
                getKey('/api/v1/discover/trending'),
            ].map((queryKey) => queryClient.invalidateQueries({ queryKey })),
        )
    }

    const dirty = country !== saved.country || language !== saved.language

    return (
        <div className="bg-background rounded-xl p-4 mt-4 flex flex-wrap items-center gap-3">
            <span className="text-sm text-muted-foreground">{t('discover-locale-hint')}</span>
            <label className="text-sm text-muted-foreground" htmlFor="for-you-country">
                {t('discover-country')}
            </label>
            <CustomSelect
                id="for-you-country"
                options={COUNTRY_OPTIONS}
                value={country}
                onChange={setCountry}
                placeholder={t('discover-country')}
            />
            <label className="text-sm text-muted-foreground" htmlFor="for-you-language">
                {t('discover-language')}
            </label>
            <CustomSelect
                id="for-you-language"
                options={LANGUAGE_OPTIONS}
                value={language}
                onChange={setLanguage}
                placeholder={t('discover-language')}
            />
            <CustomButtonPrimary disabled={!dirty || updateLocale.isPending} onClick={save}>
                {t('save')}
            </CustomButtonPrimary>
        </div>
    )
}
