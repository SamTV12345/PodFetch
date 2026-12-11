import { useState } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomInput } from '@/components/CustomInput'
import { CustomSelect } from '@/components/CustomSelect'
import { cn } from '@/lib/utils'
import {
    formatInterval,
    INTERVAL_UNITS,
    type IntervalUnit,
    joinInterval,
    STANDARD,
    splitInterval,
} from './pollingIntervals'

type IntervalFieldProps = {
    id: string
    /** Minutes, or null for "Standard". */
    value: number | null | undefined
    onChange: (minutes: number | null) => void
    /** What "Standard" currently means, in minutes. */
    standardMinutes: number
    disabled?: boolean
    className?: string
}

/**
 * An interval as a number and a unit (minutes to months), or "Standard":
 * then the number is hidden and the unit select says what Standard is.
 */
export const IntervalField = ({ id, value, onChange, standardMinutes, disabled, className }: IntervalFieldProps) => {
    const { t } = useTranslation()
    // Number and unit as entered, so typing 60 minutes doesn't turn into 1 hour.
    const initial = value == null ? null : splitInterval(value)
    const [unit, setUnit] = useState<string>(initial?.unit ?? STANDARD)
    const [text, setText] = useState(initial ? String(initial.amount) : '')

    const options = [
        { value: STANDARD, label: t('interval-standard', { interval: formatInterval(standardMinutes, t) }) },
        ...INTERVAL_UNITS.map(({ unit }) => ({ value: unit, label: t(`interval-unit-${unit}`) })),
    ]

    const changeUnit = (next: string) => {
        setUnit(next)
        if (next === STANDARD) {
            onChange(null)
            return
        }
        const typed = Number.parseInt(text, 10)
        const amount = typed > 0 ? typed : 1
        setText(String(amount))
        onChange(joinInterval(amount, next as IntervalUnit))
    }

    const changeAmount = (typed: string) => {
        setText(typed)
        const amount = Number.parseInt(typed, 10)
        if (unit !== STANDARD && amount > 0) onChange(joinInterval(amount, unit as IntervalUnit))
    }

    return (
        <div className={cn('flex items-center gap-2', className)}>
            {unit !== STANDARD && (
                <CustomInput
                    id={`${id}-amount`}
                    aria-label={t('interval-amount')}
                    className="w-20"
                    type="number"
                    min={1}
                    disabled={disabled}
                    value={text}
                    onChange={(event) => changeAmount(event.target.value)}
                    // An emptied field goes back to the last valid number.
                    onBlur={() => {
                        if (!(Number.parseInt(text, 10) > 0) && value != null) {
                            setText(String(value / (INTERVAL_UNITS.find((u) => u.unit === unit)?.minutes ?? 1)))
                        }
                    }}
                />
            )}
            <CustomSelect id={id} disabled={disabled} value={unit} options={options} onChange={changeUnit} />
        </div>
    )
}
