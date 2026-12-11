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
            {/* Anchored near the top like a command palette, so it doesn't jump
                while results come in; full screen on phones. */}
            <DialogContent
                aria-label={t('search')}
                showCloseButton={false}
                className="flex max-h-[min(40rem,80dvh)] w-full min-w-0 max-w-2xl flex-col gap-0 overflow-hidden p-0 top-[12dvh] translate-y-0 sm:max-w-2xl max-sm:inset-0 max-sm:max-h-none max-sm:max-w-none max-sm:translate-x-0 max-sm:rounded-none max-sm:ring-0"
            >
                <DialogTitle className="sr-only">{t('search')}</DialogTitle>
                <GlobalSearch onDone={() => setOpen(false)} onCancel={() => setOpen(false)} />
            </DialogContent>
        </Dialog>
    )
}
