import { useTranslation } from 'react-i18next'
import { TabButtons } from '@/components/TabButtons'
import { AddTypes } from './AddTypes'

type AddHeaderProps = {
    selectedSearchType: AddTypes
    setSelectedSearchType: (type: AddTypes) => void
    podindexConfigured: boolean
}

export const AddHeader = ({ selectedSearchType, setSelectedSearchType, podindexConfigured }: AddHeaderProps) => {
    const { t } = useTranslation()
    const tabs = [
        { value: AddTypes.ITUNES, label: 'iTunes' },
        ...(podindexConfigured ? [{ value: AddTypes.PODINDEX, label: 'PodIndex' }] : []),
        { value: AddTypes.OPML, label: t('opml-file') },
        { value: AddTypes.FEED, label: t('rss-feed-url') },
    ]
    return <TabButtons className="mb-6" tabs={tabs} value={selectedSearchType} onChange={setSelectedSearchType} />
}
