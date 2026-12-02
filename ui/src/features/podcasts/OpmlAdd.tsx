import { Upload, X } from 'lucide-react'
import { type FC, useEffect, useRef, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { IconButton } from '@/components/IconButton'
import { type FileItem, readFile } from '@/lib/files'
import { $api } from '@/lib/http'
import type { AddTypes } from './AddTypes'
import useOpmlImport from './opmlImportSlice'

type DragState = 'none' | 'allowed' | 'invalid'

type OpmlAddProps = {
    selectedSearchType: AddTypes
}

export const OpmlAdd: FC<OpmlAddProps> = () => {
    const opmlUploading = useOpmlImport((state) => state.inProgress)
    const progress = useOpmlImport((state) => state.progress)
    const setInProgress = useOpmlImport((state) => state.setInProgress)
    const fileInputRef = useRef<HTMLInputElement>(null)
    const [dragState, setDragState] = useState<DragState>('none')
    const [files, setFiles] = useState<FileItem[]>([])
    const [podcastsToUpload, setPodcastsToUpload] = useState<number>(0)
    const { t } = useTranslation()
    const uploadOpmlMutation = $api.useMutation('post', '/api/v1/podcasts/opml')

    useEffect(() => {
        if (podcastsToUpload > 0 && progress.length >= podcastsToUpload) {
            setInProgress(false)
        }
    }, [progress, podcastsToUpload, setInProgress])

    const handleClick = () => {
        fileInputRef.current?.click()
    }

    const handleInputChanged = (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0]
        if (file) {
            uploadFiles(file)
        }
    }

    const uploadFiles = (files: File) => {
        const fileList: Promise<FileItem>[] = []

        fileList.push(readFile(files))

        Promise.all(fileList).then((e) => {
            setFiles(e)
        })
    }

    const uploadOpml = () => {
        const file = files[0]
        if (!file) {
            return
        }
        const content = file.content
        const count = (content.match(/xmlUrl\s*=/gi) || []).length

        useOpmlImport.getState().setProgress([])
        useOpmlImport.getState().setMessages([])
        setPodcastsToUpload(count)

        uploadOpmlMutation.mutate({
            body: {
                content,
            },
        })
    }

    const handleDragOver = (e: React.DragEvent) => {
        e.preventDefault()
        e.dataTransfer.dropEffect = 'copy'
    }

    const handleDropColor = () => {
        switch (dragState) {
            case 'none':
                return ''
            case 'allowed':
                return 'bg-accent'
            case 'invalid':
                return 'border-solid border-destructive'
        }
    }

    const handleDrop = (e: React.DragEvent) => {
        e.preventDefault()

        const fileList: Promise<FileItem>[] = []

        for (const f of e.dataTransfer.files) {
            fileList.push(readFile(f))
        }

        Promise.all(fileList).then((e) => {
            setFiles(e)
        })

        setDragState('none')
    }

    return (
        <div className="flex flex-col gap-4 items-end">
            {
                /* Default state */
                files.length === 0 && (
                    <>
                        <button
                            type="button"
                            className={`flex flex-col justify-center gap-2 border border-dashed border-border cursor-pointer p-4 text-center rounded-lg h-40 w-full hover:bg-field focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring ${handleDropColor()}`}
                            onDragEnter={() => setDragState('allowed')}
                            onDragLeave={() => setDragState('none')}
                            onDragOver={handleDragOver}
                            onDrop={handleDrop}
                            onClick={handleClick}
                        >
                            <Upload size={32} className="text-subtle-foreground mx-auto" aria-hidden="true" />
                            <span className="text-sm text-muted-foreground">{t('drag-here')}</span>
                        </button>
                        <input
                            type={'file'}
                            ref={fileInputRef}
                            accept="application/xml, .opml"
                            hidden
                            onChange={(e) => {
                                handleInputChanged(e)
                            }}
                        />
                    </>
                )
            }
            {
                /* File selected */
                files.length > 0 && !opmlUploading && (
                    <div className="leading-[1.75] text-sm text-foreground w-full">
                        {t('following-file-uploaded')}
                        <div className="flex items-center gap-3">
                            <span>{files[0]?.name}</span>
                            <IconButton
                                label={t('remove')}
                                className="text-destructive active:scale-90"
                                onClick={() => setFiles([])}
                            >
                                <X size={16} aria-hidden="true" />
                            </IconButton>
                        </div>
                    </div>
                )
            }
            {
                /* Upload in progress */
                opmlUploading && (
                    <div className="pt-4 pb-6 w-full">
                        <span className="block text-center text-sm text-foreground">
                            {t('progress')}: {progress.length}/{podcastsToUpload}
                        </span>

                        {podcastsToUpload > 0 && progress.length > 0 && (
                            <div className="bg-border h-2.5 mt-2  rounded-full w-full">
                                <div
                                    className="bg-primary h-2.5 rounded-full"
                                    style={{ width: `${Math.min((progress.length / podcastsToUpload) * 100, 100)}%` }}
                                ></div>
                                {!opmlUploading && (
                                    <div>
                                        <svg
                                            xmlns="http://www.w3.org/2000/svg"
                                            fill="none"
                                            viewBox="0 0 24 24"
                                            strokeWidth={1.5}
                                            className="w-6 h-6 text-foreground"
                                            aria-hidden="true"
                                        >
                                            <path
                                                strokeLinecap="round"
                                                strokeLinejoin="round"
                                                d="M4.5 12.75l6 6 9-13.5"
                                            />
                                        </svg>
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                )
            }

            <CustomButtonPrimary
                disabled={files.length === 0}
                onClick={() => {
                    setInProgress(true)
                    uploadOpml()
                }}
            >
                {t('upload-opml')}
            </CustomButtonPrimary>
        </div>
    )
}
