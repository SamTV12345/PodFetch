import { Cast } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { $api } from '@/lib/http'
import { cn } from '@/lib/utils'
import { type CastDevice, deviceKindKey } from './cast'
import { useCastRemote } from './useCastRemote'
import { useStartCast } from './useStartCast'

const DeviceList = ({ onPick }: { onPick: (device: CastDevice) => void }) => {
    const { t } = useTranslation()
    // Devices change rarely.
    const devicesQuery = $api.useQuery('get', '/api/v1/cast/devices', {}, { refetchOnWindowFocus: false })
    const devices = devicesQuery.data ?? []

    if (devicesQuery.isLoading) {
        return <div className="text-sm text-muted-foreground px-2 py-1">{t('loading')}</div>
    }
    if (devices.length === 0) {
        return <div className="text-sm text-muted-foreground px-2 py-2">{t('cast-no-devices-visible')}</div>
    }
    return (
        <ul className="flex flex-col">
            {devices.map((device) => (
                <li key={device.chromecast_uuid}>
                    <button
                        type="button"
                        className="flex items-center gap-2 w-full text-left px-2 py-2 rounded-md text-sm text-foreground hover:text-muted-foreground hover:bg-accent"
                        onClick={() => onPick(device)}
                    >
                        <Cast size={18} aria-hidden="true" />
                        <span className="grow truncate">{device.name}</span>
                        <span className="text-xs text-muted-foreground">{t(deviceKindKey(device))}</span>
                    </button>
                </li>
            ))}
        </ul>
    )
}

export const CastButton = () => {
    const { t } = useTranslation()
    const cast = useCastRemote()
    const startCast = useStartCast()
    const castingOn = t('casting-on', { name: cast.deviceName, defaultValue: `Casting on ${cast.deviceName}` })
    const label = cast.isCasting ? castingOn : t('cast')

    return (
        <Popover>
            <PopoverTrigger
                render={
                    <button
                        type="button"
                        aria-label={label}
                        title={label}
                        className={cn(
                            'grid h-8 w-8 place-items-center rounded-md text-foreground transition-colors hover:bg-accent',
                            cast.isCasting && 'text-primary',
                        )}
                    >
                        <Cast size={16} fill={cast.isCasting ? 'currentColor' : 'transparent'} aria-hidden="true" />
                    </button>
                }
            />

            <PopoverContent sideOffset={6} align="end" className="min-w-[16rem] p-3">
                {cast.isCasting ? (
                    <div className="flex flex-col gap-3">
                        <div className="text-sm text-foreground">{castingOn}</div>
                        <button
                            type="button"
                            className="bg-foreground hover:bg-foreground/85 px-3 py-2 rounded-md text-sm text-background"
                            onClick={() => void cast.stop()}
                        >
                            {t('stop-casting')}
                        </button>
                    </div>
                ) : (
                    <DeviceList onPick={(device) => void startCast(device)} />
                )}
            </PopoverContent>
        </Popover>
    )
}
