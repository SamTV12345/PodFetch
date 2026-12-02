import { Globe, Laptop, type LucideIcon, Monitor, Server, Smartphone, TabletSmartphone } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { deviceName, type GPodderDevice, WEB_DEVICE_KIND } from './syncGroups'

const ICONS: Record<string, LucideIcon> = {
    [WEB_DEVICE_KIND]: Globe,
    mobile: Smartphone,
    laptop: Laptop,
    desktop: Monitor,
    server: Server,
}

export const DeviceLabel = ({ device }: { device: GPodderDevice }) => {
    const { t } = useTranslation()
    const Icon = ICONS[device.kind] ?? TabletSmartphone
    const isWeb = device.kind === WEB_DEVICE_KIND

    return (
        <div className="flex items-center gap-3 min-w-0">
            <Icon size={20} aria-hidden="true" />
            <div className="flex flex-col min-w-0">
                <span className="font-medium truncate">{deviceName(device, t)}</span>
                <span className="text-xs text-muted-foreground truncate">
                    {isWeb ? t('gpodder-web-device-description') : device.deviceId}
                </span>
            </div>
        </div>
    )
}
