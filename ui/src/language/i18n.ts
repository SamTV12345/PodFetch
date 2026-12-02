import i18n, { type BackendModule, type ResourceKey } from 'i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { initReactI18next } from 'react-i18next'
import en from '@/language/json/en.json'

/** English ships with the app (it is the fallback); the others load when chosen. */
const translations = import.meta.glob<{ default: ResourceKey }>(['./json/*.json', '!./json/en.json'])

const lazyTranslations: BackendModule = {
    type: 'backend',
    init: () => {},
    read: (language, _namespace, callback) => {
        const load = translations[`./json/${language}.json`]
        if (!load) {
            callback(null, {})
            return
        }
        load().then(
            (module) => callback(null, module.default),
            (error: Error) => callback(error, null),
        )
    },
}

export const SUPPORTED_LANGUAGES = ['da', 'de', 'en', 'es', 'fr', 'pl', 'zh']

/** Resolves once the user's language is loaded; render after it to avoid a flash of English. */
export const i18nReady = i18n
    .use(lazyTranslations)
    .use(LanguageDetector)
    .use(initReactI18next)
    .init({
        resources: { en: { translation: en } },
        partialBundledLanguages: true,
        supportedLngs: SUPPORTED_LANGUAGES,
        load: 'languageOnly',
        fallbackLng: 'en',
        // React escapes what it renders; escaping here as well showed names
        // like "Fest & Flauschig" as "Fest &amp; Flauschig".
        interpolation: { escapeValue: false },
    })

export default i18n
