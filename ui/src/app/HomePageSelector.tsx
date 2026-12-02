import { Home, ListVideo } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Outlet } from 'react-router-dom'
import { Heading1 } from '@/components/Heading1'
import { TabNav } from '@/components/TabNav'

export const HomePageSelector = () => {
    const { t } = useTranslation()
    return (
        <>
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 mb-6 xs:mb-10">
                <Heading1>{t('homepage')}</Heading1>
                <TabNav
                    label={t('homepage')}
                    items={[
                        { to: '/home/view', label: t('homepage'), icon: <Home size={18} aria-hidden="true" /> },
                        {
                            to: '/home/playlist',
                            label: t('playlists'),
                            icon: <ListVideo size={18} aria-hidden="true" />,
                        },
                    ]}
                />
            </div>
            <Outlet />
        </>
    )
}
