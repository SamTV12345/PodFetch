import { Download } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { downloadFile } from '@/lib/download'
import { client } from '@/lib/http'

type ExportType = 'local' | 'online'

const downloadOpml = async (type: ExportType) => {
    const { data } = await client.GET('/api/v1/settings/opml/{type_of}', {
        parseAs: 'text',
        params: { path: { type_of: type } },
    })
    if (data !== undefined) {
        downloadFile(new Blob([data], { type: 'text/x-opml' }), `podcast_${type}.opml`)
    }
}

/** The subscriptions as an OPML file, with links to this server or to the original feeds. */
export const SettingsOPMLExport = () => {
    const { t } = useTranslation()
    const exports: { type: ExportType; label: string }[] = [
        { type: 'local', label: t('export-with-local-urls') },
        { type: 'online', label: t('export-with-online-urls') },
    ]

    return (
        <div className="grid grid-cols-1 xs:grid-cols-[auto_1fr] items-center justify-items-start gap-x-20 gap-y-4 xs:gap-y-6 mb-10 text-foreground">
            {exports.map(({ type, label }) => (
                <div key={type} className="contents">
                    <span>{label}</span>
                    <CustomButtonSecondary
                        className="flex"
                        aria-label={`${t('download')}: ${label}`}
                        onClick={() => void downloadOpml(type).catch(() => {})}
                    >
                        <Download size={16} aria-hidden="true" />
                        {t('download')}
                    </CustomButtonSecondary>
                </div>
            ))}
        </div>
    )
}
