import { X } from 'lucide-react'
import { useTranslation } from 'react-i18next'
import { CustomSelect } from '@/components/CustomSelect'
import { DeviceLabel } from './DeviceLabel'
import { deviceName, type GPodderDevice, type GroupLayout } from './syncGroups'

type SyncGroupCardProps = {
    index: number
    devices: GPodderDevice[]
    /** Every device of the user, to offer the ones not in this group. */
    allDevices: GPodderDevice[]
    layout: GroupLayout
    disabled: boolean
    onRemoveDevice: (deviceId: string) => void
    onAddDevice: (deviceId: string) => void
    onMerge: (otherIndex: number) => void
    onDissolve: () => void
}

export const SyncGroupCard = ({
    index,
    devices,
    allDevices,
    layout,
    disabled,
    onRemoveDevice,
    onAddDevice,
    onMerge,
    onDissolve,
}: SyncGroupCardProps) => {
    const { t } = useTranslation()
    const title = t('gpodder-sync-group', { number: index + 1 })

    const addOptions = allDevices
        .filter((device) => !devices.some((member) => member.deviceId === device.deviceId))
        .map((device) => {
            const otherGroup = layout.findIndex((group) => group.includes(device.deviceId))
            const name = deviceName(device, t)
            return {
                value: device.deviceId,
                label: otherGroup >= 0 ? `${name} (${t('gpodder-in-group', { number: otherGroup + 1 })})` : name,
            }
        })
    const mergeOptions = layout.flatMap((_, other) =>
        other === index ? [] : [{ value: String(other), label: t('gpodder-sync-group', { number: other + 1 }) }],
    )

    return (
        <section aria-label={title} className="bg-background rounded-md p-4 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-3">
                <h3 className="font-semibold">{title}</h3>
                <button
                    type="button"
                    className="text-sm underline text-muted-foreground hover:text-foreground disabled:opacity-50"
                    disabled={disabled}
                    onClick={onDissolve}
                >
                    {t('gpodder-sync-group-dissolve')}
                </button>
            </div>

            <ul className="flex flex-col gap-2">
                {devices.map((device) => (
                    <li key={device.deviceId} className="flex items-center justify-between gap-3">
                        <DeviceLabel device={device} />
                        <button
                            type="button"
                            title={t('gpodder-sync-group-remove-device')}
                            aria-label={t('gpodder-sync-group-remove-device')}
                            className="text-muted-foreground hover:text-foreground disabled:opacity-50 shrink-0"
                            disabled={disabled}
                            onClick={() => onRemoveDevice(device.deviceId)}
                        >
                            <X size={18} aria-hidden="true" />
                        </button>
                    </li>
                ))}
            </ul>

            <div className="flex flex-wrap gap-3">
                {addOptions.length > 0 && (
                    <CustomSelect
                        className="min-w-56"
                        value=""
                        placeholder={t('gpodder-sync-group-add-device')}
                        aria-label={t('gpodder-sync-group-add-device')}
                        options={addOptions}
                        disabled={disabled}
                        onChange={(deviceId) => deviceId && onAddDevice(deviceId)}
                    />
                )}
                {mergeOptions.length > 0 && (
                    <CustomSelect
                        className="min-w-56"
                        value=""
                        placeholder={t('gpodder-sync-group-merge')}
                        aria-label={t('gpodder-sync-group-merge')}
                        options={mergeOptions}
                        disabled={disabled}
                        onChange={(other) => other && onMerge(Number(other))}
                    />
                )}
            </div>
        </section>
    )
}
