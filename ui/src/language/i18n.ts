import i18n from 'i18next'
import LanguageDetector from 'i18next-browser-languagedetector'
import { initReactI18next } from 'react-i18next'
import da_translation from '@/language/json/da.json'
import de_translation from '@/language/json/de.json'
import en_translation from '@/language/json/en.json'
import es_translation from '@/language/json/es.json'
import fr_translation from '@/language/json/fr.json'
import pl_translation from '@/language/json/pl.json'
import zh_translation from '@/language/json/zh.json'

const resources = {
    da: {
        translation: da_translation,
    },
    de: {
        translation: de_translation,
    },
    en: {
        translation: en_translation,
    },
    fr: {
        translation: fr_translation,
    },
    pl: {
        translation: pl_translation,
    },
    es: {
        translation: es_translation,
    },
    zh: {
        translation: zh_translation,
    },
}

i18n.use(LanguageDetector).use(initReactI18next).init({
    resources,
    fallbackLng: 'en',
})

export default i18n
