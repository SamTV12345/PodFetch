import { useTranslation } from 'react-i18next'

type PlaylistSubmitViewerProps = {
    playlistName: string
    episodeCount: number
}

export const PlaylistSubmitViewer = ({ playlistName, episodeCount }: PlaylistSubmitViewerProps) => {
    const { t } = useTranslation()

    return (
        <div className="mt-4 rounded-xl border border-border p-4">
            <div className="text-xs text-muted-foreground">{t('playlist-name')}</div>
            <div className="mt-1 text-base text-foreground font-medium">
                {playlistName.length > 0 ? playlistName : '—'}
            </div>
            <div className="mt-4 text-xs text-muted-foreground">{t('available-episodes')}</div>
            <div className="mt-1 text-base text-foreground font-medium">{episodeCount}</div>
        </div>
    )
}
