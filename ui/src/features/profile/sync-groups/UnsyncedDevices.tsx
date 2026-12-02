import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomButtonPrimary } from '@/components/CustomButtonPrimary'
import { CustomButtonSecondary } from '@/components/CustomButtonSecondary'
import { CustomCheckbox } from '@/components/CustomCheckbox'
import { DeviceLabel } from './DeviceLabel'
import type { GPodderDevice } from './syncGroups'

type UnsyncedDevicesProps = {
    devices: GPodderDevice[]
    disabled: boolean
    onCreateGroup: (deviceIds: string[]) => void
}

/** Devices in no group; picking two or more of them forms a new group. */
export const UnsyncedDevices = ({ devices, disabled, onCreateGroup }: UnsyncedDevicesProps) => {
    const { t } = useTranslation()
    const [picked, setPicked] = useState<string[]>([])
    // A device that joined a group meanwhile drops out of the selection.
    const selected = picked.filter((id) => devices.some((device) => device.deviceId === id))
    const toggle = (deviceId: string, checked: boolean) =>
        setPicked(checked ? [...selected, deviceId] : selected.filter((id) => id !== deviceId))

    return (
        <>
            {devices.length === 0 ? (
                <p className="text-sm text-muted-foreground">{t('gpodder-all-synchronized')}</p>
            ) : (
                <ul className="flex flex-col gap-2">
                    {devices.map((device) => {
                        const id = `gpodder-select-${device.deviceId}`
                        return (
                            <li key={device.deviceId} className="bg-background rounded-md p-3 flex items-center gap-3">
                                <CustomCheckbox
                                    id={id}
                                    value={selected.includes(device.deviceId)}
                                    onChange={(checked) => toggle(device.deviceId, checked)}
                                />
                                <label htmlFor={id} className="min-w-0 cursor-pointer">
                                    <DeviceLabel device={device} />
                                </label>
                            </li>
                        )
                    })}
                </ul>
            )}
            {devices.length >= 2 && (
                <div className="flex flex-wrap items-center gap-3">
                    <CustomButtonPrimary
                        disabled={selected.length < 2 || disabled}
                        onClick={() => onCreateGroup(selected)}
                    >
                        {t('gpodder-create-group')}
                    </CustomButtonPrimary>
                    {selected.length < 2 && (
                        <span className="text-xs text-muted-foreground">{t('gpodder-create-group-hint')}</span>
                    )}
                    {selected.length > 0 && (
                        <CustomButtonSecondary onClick={() => setPicked([])}>{t('cancel')}</CustomButtonSecondary>
                    )}
                </div>
            )}
        </>
    )
}
