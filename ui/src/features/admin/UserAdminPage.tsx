import { Mail, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Outlet } from 'react-router-dom'
import { Heading1 } from '@/components/Heading1'
import { TabNav } from '@/components/TabNav'

export const UserAdminPage = () => {
    const { t } = useTranslation()

    return (
        <>
            <div className="mb-7 flex flex-col justify-between gap-4 lg:flex-row lg:items-end">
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
