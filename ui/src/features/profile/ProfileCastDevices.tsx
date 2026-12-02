import { Cast } from 'lucide-react'
import { type FC, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { Chip } from '@/components/Chip'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { useCurrentUser, useIsAdmin } from '@/features/auth/useCurrentUser'
import { $api } from '@/lib/http'
import { useSnackbar } from '@/lib/toast'
import type { components } from '../../../schema'

type CastDevice = components['schemas']['CastDeviceResponse']
type DiscoveredDevice = components['schemas']['DiscoveredCastDeviceResponse']

const formatLastSeen = (value: string | null | undefined) => {
    if (!value) return ''
    const date = new Date(value)
    if (Number.isNaN(date.getTime())) return value
    return date.toLocaleString()
}

export const ProfileCastDevices: FC = () => {
    const { t } = useTranslation()
    const { enqueueSnackbar } = useSnackbar()
    const [showAgentInfo, setShowAgentInfo] = useState(false)
    const [discovered, setDiscovered] = useState<DiscoveredDevice[] | null>(null)

    const me = useCurrentUser()
    const isAdmin = useIsAdmin()

    const devicesQuery = $api.useQuery('get', '/api/v1/cast/devices')
    const discoverMutation = $api.useMutation('post', '/api/v1/cast/devices/discover')

    const devices: CastDevice[] = devicesQuery.data ?? []

    const runDiscover = async () => {
        try {
            const result = await discoverMutation.mutateAsync({})
            setDiscovered(result)
            if (result.length === 0) {
                enqueueSnackbar(t('cast-discover-empty'), { variant: 'info' })
            }
        } catch {
            // surfaced by middleware
        }
    }

    const apiKey = me.data?.apiKey ?? 'YOUR_API_KEY'
    const agentSnippet = `podfetch --agent --remote https://your.podfetch.example --api-key ${apiKey}`

    return (
        <div className="flex flex-col gap-6 text-foreground">
            <div>
                <p className="text-sm text-muted-foreground mb-3">{t('cast-section-description')}</p>
            </div>

            {devicesQuery.isLoading ? (
                <div className="text-sm text-muted-foreground">{t('loading')}</div>
            ) : devices.length === 0 ? (
                <div className="bg-background rounded-md p-4 text-sm text-muted-foreground">
                    {t('cast-no-devices-empty-state')}
                </div>
            ) : (
                <ul className="flex flex-col gap-2">
                    {devices.map((device) => (
                        <li
                            key={device.chromecast_uuid}
                            className="bg-background rounded-md p-3 grid grid-cols-[auto_1fr_auto] items-center gap-3"
                        >
                            <Cast size={22} />
                            <div className="flex flex-col">
                                <span className="font-medium">{device.name}</span>
                                <span className="text-xs text-muted-foreground">
                                    {device.ip ? `${device.ip} · ` : ''}
                                    {device.last_seen_at
                                        ? `${t('cast-last-seen')}: ${formatLastSeen(device.last_seen_at)}`
                                        : ''}
                                </span>
                                {device.agent_id && (
                                    <span className="text-xs text-muted-foreground mt-1">
                                        {t('cast-agent-id')}: <code>{device.agent_id}</code>
                                    </span>
                                )}
                            </div>
                            <Chip tone={device.kind === 'chromecast_shared' ? 'accent' : 'default'}>
                                {device.kind === 'chromecast_shared' ? t('cast-kind-shared') : t('cast-kind-personal')}
                            </Chip>
                        </li>
                    ))}
                </ul>
            )}

            {isAdmin && (
                <div className="flex flex-col gap-3">
                    <div className="flex flex-wrap items-center gap-3">
                        <CustomButtonPrimary
                            loading={discoverMutation.isPending}
                            onClick={runDiscover}
                            className="shrink-0 whitespace-nowrap"
                        >
                            {t('cast-discover')}
                        </CustomButtonPrimary>
                        <span className="text-xs text-muted-foreground flex-1 min-w-0">
                            {t('cast-discover-informational')}
                        </span>
                    </div>
                    {discovered !== null && (
                        <div className="bg-background rounded-md p-3">
                            <h3 className="text-sm font-semibold mb-2">{t('cast-discovered-results')}</h3>
                            {discovered.length === 0 ? (
                                <p className="text-sm text-muted-foreground">{t('cast-discover-empty')}</p>
                            ) : (
                                <ul className="flex flex-col gap-1 text-sm">
                                    {discovered.map((d) => (
                                        <li key={d.uuid} className="grid grid-cols-[1fr_auto] gap-2">
                                            <span>
                                                {d.friendly_name}
                                                {d.model ? (
                                                    <span className="text-muted-foreground"> · {d.model}</span>
                                                ) : null}
                                            </span>
                                            <span className="text-muted-foreground text-xs">
                                                {d.ip ? `${d.ip}:${d.port}` : `:${d.port}`}
                                            </span>
                                        </li>
                                    ))}
                                </ul>
                            )}
                        </div>
                    )}
                </div>
            )}

            <div className="flex flex-col gap-2">
                <button
                    type="button"
                    className="text-left text-sm underline text-foreground hover:text-muted-foreground w-fit"
                    onClick={() => setShowAgentInfo((prev) => !prev)}
                >
                    {showAgentInfo ? t('cast-how-to-run-agent-hide') : t('cast-how-to-run-agent')}
                </button>
                {showAgentInfo && (
                    <div className="bg-background rounded-md p-3 text-sm flex flex-col gap-2">
                        <p>{t('cast-how-to-run-agent-description')}</p>
                        <pre className="bg-muted p-2 rounded-md overflow-x-auto text-xs">
                            <code>{agentSnippet}</code>
                        </pre>
                        <p className="text-xs text-muted-foreground">{t('cast-how-to-run-agent-api-key-here')}</p>
                    </div>
                )}
            </div>
        </div>
    )
}
