import type { FC, ReactNode } from 'react'
import { SettingsInfoIcon } from '@/components/SettingsInfoIcon'

type SettingRowProps = {
    /** Id of the control, so the label points at it. */
    id: string
    label: string
    /** Translation keys of the explanation shown behind the info icon. */
    help?: { headerKey: string; textKey: string }
    children: ReactNode
}

/** A label (with optional help) and its control, as one row of the settings grid. */
export const SettingRow: FC<SettingRowProps> = ({ id, label, help, children }) => (
    <>
        <span className="col-span-2 text-foreground">
            <label htmlFor={id}>{label}</label>
            {help && <SettingsInfoIcon headerKey={help.headerKey} textKey={help.textKey} />}
        </span>
        {children}
    </>
)
