import { Upload, X } from 'lucide-react'
import { type DragEvent, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { IconButton } from '@/components/IconButton'
import { $api } from '@/lib/http'
import { cn } from '@/lib/utils'
import useOpmlImport, { countFeeds, isImporting } from './opmlImportSlice'

type OpmlFile = { name: string; content: string }

const readOpml = async (file: File): Promise<OpmlFile> => ({ name: file.name, content: await file.text() })

const DropZone = ({ onFile }: { onFile: (file: File) => void }) => {
    const { t } = useTranslation()
    const inputRef = useRef<HTMLInputElement>(null)
    const [dragging, setDragging] = useState(false)

    const drop = (event: DragEvent) => {
        event.preventDefault()
        setDragging(false)
        const file = event.dataTransfer.files[0]
        if (file) onFile(file)
    }

    return (
        <>
            <button
                type="button"
                className={cn(
                    'flex flex-col justify-center gap-2 border border-dashed border-border cursor-pointer p-4 text-center rounded-lg h-40 w-full hover:bg-field focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
                    dragging && 'bg-accent',
                )}
                onDragEnter={() => setDragging(true)}
                onDragLeave={() => setDragging(false)}
                onDragOver={(event) => {
                    event.preventDefault()
                    event.dataTransfer.dropEffect = 'copy'
                }}
                onDrop={drop}
                onClick={() => inputRef.current?.click()}
            >
                <Upload size={32} className="text-subtle-foreground mx-auto" aria-hidden="true" />
                <span className="text-sm text-muted-foreground">{t('drag-here')}</span>
            </button>
            <input
                ref={inputRef}
                type="file"
                accept="application/xml, .opml"
                hidden
                data-testid="opml-file-input"
                onChange={(event) => {
                    const file = event.target.files?.[0]
                    if (file) onFile(file)
                }}
            />
        </>
    )
}

const ImportProgress = () => {
    const { t } = useTranslation()
    const expected = useOpmlImport((state) => state.expected)
    const done = useOpmlImport((state) => state.results.length)
    const errors = useOpmlImport((state) => state.errors)

    return (
        <div className="pt-4 pb-6 w-full text-sm text-foreground">
            <span className="block text-center">
                {t('progress')}: {done}/{expected}
            </span>
            <div
                className="bg-border h-2.5 mt-2 rounded-full w-full"
                role="progressbar"
                aria-valuemin={0}
                aria-valuemax={expected}
                aria-valuenow={done}
                aria-label={t('progress')}
            >
                <div
                    className="bg-primary h-2.5 rounded-full"
                    style={{ width: `${Math.min((done / Math.max(expected, 1)) * 100, 100)}%` }}
                />
            </div>
            {errors.length > 0 && (
                <ul className="mt-3 text-destructive list-disc pl-5">
                    {errors.map((error, index) => (
                        // biome-ignore lint/suspicious/noArrayIndexKey: the same error can come for several feeds
                        <li key={index}>{error}</li>
                    ))}
                </ul>
            )}
        </div>
    )
}

/** Adds the podcasts of an OPML file (e.g. exported from another podcast app). */
export const OpmlAdd = () => {
    const { t } = useTranslation()
    const [file, setFile] = useState<OpmlFile>()
    const importing = useOpmlImport(isImporting)
    const finished = useOpmlImport((state) => state.expected > 0 && !isImporting(state))
    const upload = $api.useMutation('post', '/api/v1/podcasts/opml')

    const startImport = () => {
        if (!file) return
        useOpmlImport.getState().start(countFeeds(file.content))
        upload.mutate({ body: { content: file.content } })
    }

    return (
        <div className="flex flex-col gap-4 items-end">
            {!file && <DropZone onFile={(selected) => void readOpml(selected).then(setFile)} />}
            {file && !importing && !finished && (
                <div className="leading-[1.75] text-sm text-foreground w-full">
                    {t('following-file-uploaded')}
                    <div className="flex items-center gap-3">
                        <span>{file.name}</span>
                        <IconButton
                            label={t('remove')}
                            className="text-destructive active:scale-90"
                            onClick={() => setFile(undefined)}
                        >
                            <X size={16} aria-hidden="true" />
                        </IconButton>
                    </div>
                </div>
            )}
            {(importing || finished) && <ImportProgress />}
            <CustomButtonPrimary disabled={!file || importing} onClick={startImport}>
                {t('upload-opml')}
            </CustomButtonPrimary>
        </div>
    )
}
