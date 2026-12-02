import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog'
import { useKeyDown } from '@/hooks/useKeyDown'
import { EpisodeSearch } from './EpisodeSearch'

export const EpisodeSearchModal = () => {
    const [open, setOpen] = useState<boolean>(false)
    const navigate = useNavigate()

    // The dialog focuses the search field when it opens and gives focus back when it closes.
    useKeyDown(['f'], () => setOpen((wasOpen) => !wasOpen), { ctrl: true, whileFocused: true })

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent aria-label="Episode search" className="max-w-4xl w-full p-4 sm:max-w-4xl">
                <DialogTitle className="sr-only">Episode search</DialogTitle>
                {/*
                Max-height of search results section should be the lesser of:
                    - 24rem
                    - Or, for when screen height is smaller: viewport height - vertical padding/spacing - height of search field
                */}
                <EpisodeSearch
                    onClickResult={(episode) => {
                        setOpen(false)
                        navigate(`/podcasts/${episode.podcast_id}/episodes/${episode.id}`)
                    }}
                    classNameResults="max-h-[min(24rem,calc(100vh-3rem-3rem))]"
                    showBlankState={false}
                />
            </DialogContent>
        </Dialog>
    )
}
