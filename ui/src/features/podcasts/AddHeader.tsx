import type { FC } from 'react'
import { useTranslation } from 'react-i18next'
import type { components } from '../../../schema'
import { AddTypes } from './AddTypes'

type AddHeaderProps = {
    selectedSearchType: AddTypes
    setSelectedSearchType: (type: AddTypes) => void
    configModel: components['schemas']['ConfigModel'] | undefined
}

export const AddHeader: FC<AddHeaderProps> = ({ selectedSearchType, setSelectedSearchType, configModel }) => {
    const { t } = useTranslation()

    return (
        <div role="tablist" className="flex flex-wrap gap-2 border-b border-border mb-6 text-muted-foreground">
            <button
                type="button"
                role="tab"
                aria-selected={selectedSearchType === 'itunes'}
                className={`cursor-pointer inline-block px-2 py-4 ${selectedSearchType === 'itunes' ? 'border-b-2 border-foreground text-foreground' : ''}`}
                onClick={() => setSelectedSearchType(AddTypes.ITUNES)}
            >
                iTunes
            </button>
            {configModel?.podindexConfigured && (
                <button
                    type="button"
                    role="tab"
                    aria-selected={selectedSearchType === 'podindex'}
                    className={`cursor-pointer inline-block px-2 py-4 ${selectedSearchType === 'podindex' ? 'border-b-2 border-foreground text-foreground' : ''}`}
                    onClick={() => setSelectedSearchType(AddTypes.PODINDEX)}
                >
                    PodIndex
                </button>
            )}
            <button
                type="button"
                role="tab"
                aria-selected={selectedSearchType === 'opml'}
                className={`cursor-pointer inline-block px-2 py-4 ${selectedSearchType === 'opml' ? 'border-b-2 border-foreground text-foreground' : ''}`}
                onClick={() => setSelectedSearchType(AddTypes.OPML)}
            >
                {t('opml-file')}
            </button>
            <button
                type="button"
                role="tab"
                aria-selected={selectedSearchType === 'feed'}
                className={`cursor-pointer inline-block px-2 py-4 ${selectedSearchType === 'feed' ? 'border-b-2 border-foreground text-foreground' : ''}`}
                onClick={() => setSelectedSearchType(AddTypes.FEED)}
            >
                {t('rss-feed-url')}
            </button>
        </div>
    )
}
