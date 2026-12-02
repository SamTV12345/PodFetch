import { Mail, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Outlet } from 'react-router-dom'
import { Heading1 } from '@/components/Heading1'
import { TabNav } from '@/components/TabNav'

export const UserAdminPage = () => {
    const { t } = useTranslation()

    return (
        <>
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-6 mb-6 xs:mb-10">
                <Heading1>{t('administration')}</Heading1>
                <TabNav
                    label={t('administration')}
                    items={[
                        { to: 'users', label: t('users'), icon: <Users size={18} aria-hidden="true" /> },
                        { to: 'invites', label: t('invites'), icon: <Mail size={18} aria-hidden="true" /> },
                    ]}
                />
            </div>
            <Outlet />
        </>
    )
}
