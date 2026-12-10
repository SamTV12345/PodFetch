import { CircleUserRound, Info, LogOut, Settings, Users } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { CustomDropdownMenu, type MenuItem } from '@/components/CustomDropdownMenu'
import { removeLogin } from '@/features/auth/loginStorage'
import { useCurrentUser, useIsAdmin } from '@/features/auth/useCurrentUser'
import { $api, client } from '@/lib/http'

const logout = async () => {
    // Ends a two-factor login session on the server; a password needs nothing.
    await client.POST('/api/v1/logout').catch(() => {})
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
                <span className="grid h-10 w-10 place-items-center rounded-full bg-border text-sm font-semibold text-foreground uppercase transition-colors hover:bg-input">
                    {user?.username.charAt(0) ?? <CircleUserRound size={20} aria-hidden="true" />}
                </span>
            }
        />
    )
}
