import { Cast } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Chip } from '@/components/Chip'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { useCurrentUser, useIsAdmin } from '@/features/auth/useCurrentUser'
import { $api, apiURL } from '@/lib/http'
import { enqueueSnackbar } from '@/lib/toast'
import type { components } from '../../../../schema'

type CastDevice = components['schemas']['CastDeviceResponse']

const formatLastSeen = (value: string) => {
    const date = new Date(value)
    return Number.isNaN(date.getTime()) ? value : date.toLocaleString()
}

const DeviceItem = ({ device }: { device: CastDevice }) => {
    const { t } = useTranslation()
    const shared = device.kind === 'chromecast_shared'
    const details = [device.ip, device.last_seen_at && `${t('cast-last-seen')}: ${formatLastSeen(device.last_seen_at)}`]

    return (
        <li className="bg-background rounded-md p-3 grid grid-cols-[auto_1fr_auto] items-center gap-3">
            <Cast size={22} aria-hidden="true" />
            <div className="flex flex-col">
                <span className="font-medium">{device.name}</span>
                <span className="text-xs text-muted-foreground">{details.filter(Boolean).join(' · ')}</span>
                {device.agent_id && (
                    <span className="text-xs text-muted-foreground mt-1">
                        {t('cast-agent-id')}: <code>{device.agent_id}</code>
                    </span>
                )}
            </div>
            <Chip tone={shared ? 'accent' : 'default'}>{t(shared ? 'cast-kind-shared' : 'cast-kind-personal')}</Chip>
        </li>
    )
}

/** Admins look for cast devices on the server's network. */
const Discovery = () => {
    const { t } = useTranslation()
    const discover = $api.useMutation('post', '/api/v1/cast/devices/discover', {
        onSuccess: (found) => {
            if (found.length === 0) enqueueSnackbar(t('cast-discover-empty'), { variant: 'info' })
        },
    })
    const found = discover.data

    return (
        <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-3">
                <CustomButtonPrimary
                    loading={discover.isPending}
                    onClick={() => discover.mutate({})}
                    className="shrink-0 whitespace-nowrap"
                >
                    {t('cast-discover')}
                </CustomButtonPrimary>
                <span className="text-xs text-muted-foreground flex-1 min-w-0">{t('cast-discover-informational')}</span>
            </div>
            {found && (
                <section className="bg-background rounded-md p-3">
                    <h3 className="text-sm font-semibold mb-2">{t('cast-discovered-results')}</h3>
                    {found.length === 0 ? (
                        <p className="text-sm text-muted-foreground">{t('cast-discover-empty')}</p>
                    ) : (
                        <ul className="flex flex-col gap-1 text-sm">
                            {found.map((device) => (
                                <li key={device.uuid} className="grid grid-cols-[1fr_auto] gap-2">
                                    <span>
                                        {device.friendly_name}
                                        {device.model && (
                                            <span className="text-muted-foreground"> · {device.model}</span>
                                        )}
                                    </span>
                                    <span className="text-muted-foreground text-xs">
                                        {device.ip ?? ''}:{device.port}
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </section>
            )}
        </div>
    )
}

/** How to run a cast agent on another machine, filled in with this server and the user's API key. */
const AgentInstructions = () => {
    const { t } = useTranslation()
    const apiKey = useCurrentUser().data?.apiKey ?? 'YOUR_API_KEY'

    return (
        <details className="flex flex-col gap-2 text-sm">
            <summary className="cursor-pointer underline text-foreground hover:text-muted-foreground w-fit">
                {t('cast-how-to-run-agent')}
            </summary>
            <div className="bg-background rounded-md p-3 mt-2 flex flex-col gap-2">
                <p>{t('cast-how-to-run-agent-description')}</p>
                <pre className="bg-muted p-2 rounded-md overflow-x-auto text-xs">
                    <code>{`podfetch --agent --remote ${apiURL} --api-key ${apiKey}`}</code>
                </pre>
                <p className="text-xs text-muted-foreground">{t('cast-how-to-run-agent-api-key-here')}</p>
            </div>
        </details>
    )
}

export const ProfileCastDevices = () => {
    const { t } = useTranslation()
    const isAdmin = useIsAdmin()
    const devices = $api.useQuery('get', '/api/v1/cast/devices')

    return (
        <div className="flex flex-col gap-6 text-foreground">
            <p className="text-sm text-muted-foreground">{t('cast-section-description')}</p>
            {devices.isPending ? (
                <div className="text-sm text-muted-foreground">{t('loading')}</div>
            ) : !devices.data?.length ? (
                <div className="bg-background rounded-md p-4 text-sm text-muted-foreground">
                    {t('cast-no-devices-empty-state')}
                </div>
            ) : (
                <ul className="flex flex-col gap-2">
                    {devices.data.map((device) => (
                        <DeviceItem key={device.chromecast_uuid} device={device} />
                    ))}
                </ul>
            )}
            {isAdmin && <Discovery />}
            <AgentInstructions />
        </div>
    )
}
