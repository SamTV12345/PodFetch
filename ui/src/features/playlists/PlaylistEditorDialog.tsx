import { Dialog, DialogContent } from '@/components/ui/dialog'
import type { components } from '../../../schema'
import { PlaylistWizard } from './PlaylistWizard'

type PlaylistEditorDialogProps = {
    open: boolean
    onOpenChange: (open: boolean) => void
    /** The playlist to edit; leave it out to create one. */
    playlist?: components['schemas']['PlaylistDto']
}

export const PlaylistEditorDialog = ({ open, onOpenChange, playlist }: PlaylistEditorDialogProps) => (
    <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="max-w-5xl w-full md:w-[70%] max-h-[92vh] overflow-hidden sm:max-w-5xl">
            <PlaylistWizard key={playlist?.id ?? 'new'} playlist={playlist} onDone={() => onOpenChange(false)} />
        </DialogContent>
    </Dialog>
)
