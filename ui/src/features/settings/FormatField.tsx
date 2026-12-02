import { useQuery } from '@tanstack/react-query'
import { Info } from 'lucide-react'
import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomInput } from '@/components/CustomInput'
import { IconButton } from '@/components/IconButton'
import { useDebouncedValue } from '@/hooks/useDebouncedValue'
import { errorMessage } from '@/lib/errors'
import { client } from '@/lib/http'
import { EpisodeFormatModal } from './EpisodeFormatModal'

type FormatFieldProps = {
    id: string
    /** Translation keys of the field's label and of its preview's label. */
    labelKey: string
    sampleKey: string
    /** The placeholders the format may use, listed in the help dialog. */
    placeholders: string[]
    previewPath: '/api/v1/episodes/formatting' | '/api/v1/podcasts/formatting'
    value: string
    onChange: (value: string) => void
}

/** A naming format with its placeholder help and a live preview of the resulting name. */
export const FormatField = ({
    id,
    labelKey,
    sampleKey,
    placeholders,
    previewPath,
    value,
    onChange,
}: FormatFieldProps) => {
    const { t } = useTranslation()
    const [helpOpen, setHelpOpen] = useState(false)
    // Preview once the format stopped changing; an invalid format previews as its error.
    const content = useDebouncedValue(value, 1000)
    const preview = useQuery({
        queryKey: [previewPath, content],
        queryFn: async () => (await client.POST(previewPath, { body: { content } })).data ?? '',
        retry: false,
    })
    const previewText = preview.error ? errorMessage(preview.error) : (preview.data ?? '')

    return (
        <>
            <EpisodeFormatModal heading={t(labelKey)} open={helpOpen} onOpenChange={setHelpOpen}>
                <ul className="list-disc text-foreground">
                    {placeholders.map((placeholder) => (
                        <li key={placeholder}>{`{${placeholder}}`}</li>
                    ))}
                </ul>
            </EpisodeFormatModal>

            <div className="flex flex-col gap-2 xs:contents mb-4">
                <span className="flex items-center gap-1">
                    <label className="text-foreground" htmlFor={id}>
                        {t(labelKey)}
                    </label>
                    <IconButton
                        label={t('show-format-help')}
                        className="text-muted-foreground hover:text-foreground active:scale-95"
                        onClick={() => setHelpOpen(true)}
                    >
                        <Info size={16} aria-hidden="true" />
                    </IconButton>
                </span>
                <CustomInput id={id} value={value} onChange={(event) => onChange(event.target.value)} />
            </div>

            <div className="flex flex-col gap-2 xs:contents mb-4">
                <label className="text-foreground" htmlFor={`${id}-sample`}>
                    {t(sampleKey)}
                </label>
                <CustomInput id={`${id}-sample`} value={previewText} readOnly disabled />
            </div>
        </>
    )
}
