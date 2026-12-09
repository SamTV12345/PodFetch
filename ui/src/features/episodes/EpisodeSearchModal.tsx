import { useTranslation } from 'react-i18next'
import useCommon from '@/app/CommonSlice'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { useKeyDown } from '@/hooks/useKeyDown'
import { GlobalSearch } from './GlobalSearch'

export const EpisodeSearchModal = () => {
    const open = useCommon((state) => state.searchOpen)
    const setOpen = useCommon((state) => state.setSearchOpen)
    const { t } = useTranslation()

    // The dialog focuses the search field when it opens and gives focus back when it closes.
    useKeyDown(['f'], () => setOpen(!useCommon.getState().searchOpen), { ctrl: true, whileFocused: true })
    useKeyDown(['/'], () => setOpen(true))

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent
                aria-label={t('search')}
                className="w-full min-w-0 max-w-2xl overflow-hidden p-4 sm:max-w-2xl"
            >
                <DialogTitle className="sr-only">{t('search')}</DialogTitle>
                <GlobalSearch onDone={() => setOpen(false)} />
            </DialogContent>
        </Dialog>
    )
}
