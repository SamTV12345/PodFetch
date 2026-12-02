import { Languages } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { CustomSelect } from '@/components/CustomSelect'

const languageOptions = [
    { value: 'da', label: 'Dansk' },
    { value: 'de', label: 'Deutsch' },
    { value: 'en', label: 'English' },
    { value: 'fr', label: 'Français' },
    { value: 'pl', label: 'Polski' },
    { value: 'es', label: 'Español' },
    { value: 'zh', label: '中文' },
]

export const LanguageDropdown = () => {
    const { i18n } = useTranslation()

    /* Responsiveness handled via stylesheet */
    return (
        <CustomSelect
            // Only the icon on small screens.
            className="border-0 p-0 hover:text-muted-foreground xs:pl-6 xs:pr-2 xs:py-2"
            valueClassName="sr-only xs:not-sr-only"
            icon={<Languages size={16} aria-hidden="true" />}
            aria-label="Language"
            onChange={(language) => void i18n.changeLanguage(language)}
            options={languageOptions}
            value={i18n.resolvedLanguage ?? 'en'}
        />
    )
}
