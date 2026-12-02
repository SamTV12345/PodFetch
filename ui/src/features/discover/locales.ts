import type { Option } from '@/components/CustomSelect'

// Derived from the UI translations shipped in ui/src/language/json/.

/** ISO-639-1 codes (the Podcast Index `lang` filter). */
export const LANGUAGE_OPTIONS: Option[] = [
    { value: 'da', label: 'Dansk' },
    { value: 'de', label: 'Deutsch' },
    { value: 'en', label: 'English' },
    { value: 'es', label: 'Español' },
    { value: 'fr', label: 'Français' },
    { value: 'pl', label: 'Polski' },
    { value: 'zh', label: '中文' },
]

/** ISO-3166-1 alpha-2 codes (the iTunes charts `country` segment). */
export const COUNTRY_OPTIONS: Option[] = [
    { value: 'dk', label: 'Danmark' },
    { value: 'de', label: 'Deutschland' },
    { value: 'cn', label: '中国' },
    { value: 'us', label: 'USA' },
    { value: 'gb', label: 'United Kingdom' },
    { value: 'es', label: 'España' },
    { value: 'fr', label: 'France' },
    { value: 'pl', label: 'Polska' },
]
