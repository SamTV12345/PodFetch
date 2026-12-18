import type { FC } from 'react'
import { useTranslation } from 'react-i18next'
import { CustomInput } from '@/components/CustomInput'
import { minutesToSeconds, secondsToMinutes } from './durationLimit'

type DurationLimitFieldProps = {
    id: string
    /** The limit in seconds; empty: no limit. */
    seconds: number | null | undefined
    onChange: (seconds: number | null) => void
}

/** A limit on the length of episodes, entered in minutes. */
export const DurationLimitField: FC<DurationLimitFieldProps> = ({ id, seconds, onChange }) => {
    const { t } = useTranslation()
    return (
        <CustomInput
            id={id}
            type="number"
            min={0}
            placeholder={t('no-limit')}
            value={secondsToMinutes(seconds)}
            onChange={(e) => onChange(minutesToSeconds(e.target.value))}
        />
    )
}
