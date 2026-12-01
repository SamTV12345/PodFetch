import type { ReactNode } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomInput } from '@/components/CustomInput'
import { SettingsInfoIcon } from '@/components/SettingsInfoIcon'
import { Switcher } from '@/components/Switcher'

type SettingFieldProps = {
    /**
     * The control's id. It doubles as the translation key of the label and,
     * with `withHelp`, of the help text (`<id>-explanation`).
     */
    id: string
    withHelp?: boolean
    /** Shown next to the label, e.g. an action that belongs to the setting. */
    action?: ReactNode
    children: ReactNode
}

/** One row of the settings grid: the label (with help) on the left, the control on the right. */
export const SettingField = ({ id, withHelp = false, action, children }: SettingFieldProps) => {
    const { t } = useTranslation()

    return (
        <div className="flex flex-col gap-2 xs:contents mb-4">
            <div className="flex items-center gap-1">
                <label htmlFor={id}>{t(id)}</label>
                {withHelp && <SettingsInfoIcon headerKey={id} textKey={`${id}-explanation`} />}
                {action && <span className="ml-5">{action}</span>}
            </div>
            {children}
        </div>
    )
}

type SwitchSettingProps = Omit<SettingFieldProps, 'children'> & {
    checked: boolean
    onChange: (checked: boolean) => void
}

export const SwitchSetting = ({ checked, onChange, ...field }: SwitchSettingProps) => (
    <SettingField {...field}>
        <Switcher id={field.id} checked={checked} onChange={onChange} className="xs:justify-self-end" />
    </SettingField>
)

type NumberSettingProps = Omit<SettingFieldProps, 'children'> & {
    value: number
    min?: number
    onChange: (value: number) => void
}

export const NumberSetting = ({ value, min = 0, onChange, ...field }: NumberSettingProps) => (
    <SettingField {...field}>
        <CustomInput
            id={field.id}
            className="w-20"
            type="number"
            min={min}
            value={value}
            // An emptied field counts as the minimum rather than NaN.
            onChange={(event) => onChange(Math.max(min, Number.parseInt(event.target.value, 10) || min))}
        />
    </SettingField>
)
