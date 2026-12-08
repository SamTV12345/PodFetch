import { getLocales } from 'expo-localization'
import i18n from 'i18next'
import { initReactI18next } from 'react-i18next'
import translationDe from './de.json'
import translationEn from './en.json'

const resources = {
    de: { translation: translationDe },
    en: { translation: translationEn },
}

i18n.use(initReactI18next).init({
    lng: getLocales()[0]?.languageCode ?? 'en',
    resources,
    fallbackLng: 'en',
})

export default i18n
