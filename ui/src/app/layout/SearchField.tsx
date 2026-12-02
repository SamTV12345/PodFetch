import { Search } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import useCommon from '../CommonSlice'

/** Looks like a search field and opens the episode search dialog, which does the searching. */
export const SearchField = () => {
    const { t } = useTranslation()
    const setSearchOpen = useCommon((state) => state.setSearchOpen)

    return (
        <button
            type="button"
            onClick={() => setSearchOpen(true)}
            aria-label={t('open-search')}
            aria-keyshortcuts="/"
            className="flex h-10 min-w-0 flex-1 max-w-[32.5rem] items-center gap-2 rounded-lg border border-input bg-card px-3 text-left text-sm text-muted-foreground transition-colors hover:border-foreground/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring"
        >
            <Search size={16} aria-hidden="true" />
            <span className="grow truncate" aria-hidden="true">
                {t('search-everything')}
            </span>
            <kbd className="hidden sm:block rounded-sm border border-border px-1.5 font-sans text-xs">/</kbd>
        </button>
    )
}
