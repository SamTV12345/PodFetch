import { CircleUserRound, Info, LogOut, Settings, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { CustomDropdownMenu, type MenuItem } from '@/components/CustomDropdownMenu'
import { removeLogin } from '@/features/auth/login'
import { useCurrentUser, useIsAdmin } from '@/features/auth/useCurrentUser'
import { $api } from '@/lib/http'

const logout = () => {
    removeLogin()
    window.location.reload()
}

export const UserMenu = () => {
    const { t } = useTranslation()
    const user = useCurrentUser().data
    const isAdmin = useIsAdmin()
    const config = $api.useQuery('get', '/api/v1/sys/config').data
    const canLogOut = config?.oidcConfigured || config?.basicAuth

    const menuItems: MenuItem[] = user
        ? [
              { icon: <CircleUserRound size={16} aria-hidden="true" />, translationKey: 'profile', path: '/profile' },
              ...(isAdmin
                  ? [
                        {
                            icon: <Settings size={16} aria-hidden="true" />,
                            translationKey: 'settings',
                            path: '/settings',
                        },
                        { icon: <Info size={16} aria-hidden="true" />, translationKey: 'system-info', path: '/info' },
                        {
                            icon: <Users size={16} aria-hidden="true" />,
                            translationKey: 'administration',
                            path: '/administration',
                        },
                    ]
                  : []),
              ...(canLogOut
                  ? [{ icon: <LogOut size={16} aria-hidden="true" />, translationKey: 'logout', onClick: logout }]
                  : []),
          ]
        : []

    return (
        <CustomDropdownMenu
            label={t('account-menu', { name: user?.username ?? '' })}
            menuItems={menuItems}
            trigger={
                <>
                    <span className="hidden md:block text-foreground">{user?.username}</span>
                    <CircleUserRound
                        className="text-foreground hover:text-muted-foreground"
                        size={20}
                        aria-hidden="true"
                    />
                </>
            }
        />
    )
}
