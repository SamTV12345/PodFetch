import { CircleUserRound, Info, LogOut, Settings, Users } from 'lucide-react'
import { type FC, useMemo } from 'react'
import { CustomDropdownMenu, type MenuItem } from '@/components/CustomDropdownMenu'
import { removeLogin } from '@/features/auth/login'
import { $api } from '@/lib/http'

const AccountTrigger = () => {
    const me = $api.useQuery('get', '/api/v1/users/{username}', {
        params: {
            path: {
                username: 'me',
            },
        },
    })

    return (
        <>
            <span className="hidden md:block ui-text">{me.data?.username}</span>
            <CircleUserRound className="ui-text hover:ui-text-hover" size={20} />
        </>
    )
}

export const UserMenu: FC = () => {
    const configModel = $api.useQuery('get', '/api/v1/sys/config')
    const { data, isLoading } = $api.useQuery('get', '/api/v1/users/{username}', {
        params: {
            path: {
                username: 'me',
            },
        },
    })

    const menuItems: Array<MenuItem> = useMemo(() => {
        if (isLoading || !data) {
            return []
        }
        const menuItems: Array<MenuItem> = []

        menuItems.push({
            icon: <CircleUserRound size={16} />,
            translationKey: 'profile',
            path: 'profile',
        })

        if (data.role === 'admin') {
            menuItems.push({
                icon: <Settings size={16} />,
                translationKey: 'settings',
                path: 'settings',
            })
            menuItems.push({
                icon: <Info size={16} />,
                translationKey: 'system-info',
                path: 'info',
            })
        }

        if (data.role === 'admin') {
            menuItems.push({
                icon: <Users size={16} />,
                translationKey: 'administration',
                path: 'administration',
            })
        }

        if (configModel?.data?.oidcConfigured || configModel?.data?.basicAuth) {
            menuItems.push({
                icon: <LogOut size={16} />,
                translationKey: 'logout',
                onClick: () => {
                    removeLogin()
                    window.location.reload()
                },
            })
        }
        return menuItems
    }, [configModel, data, isLoading])

    return <CustomDropdownMenu menuItems={menuItems} trigger={<AccountTrigger />} />
}
