import type { FC } from 'react'
import { LoadingSkeletonSpan } from '@/components/ui/LoadingSkeletonSpan'

type SwitcherProps = {
    checked?: boolean
    className?: string
    id?: string
    onChange: (checked: boolean) => void
    disabled?: boolean
    loading?: boolean
    /** Name for screen readers when no <label htmlFor={id}> points at the switch. */
    'aria-label'?: string
}

export const Switcher: FC<SwitcherProps> = ({
    checked,
    className = '',
    id,
    onChange,
    disabled,
    loading,
    'aria-label': ariaLabel,
}) => {
    if (loading) {
        return <LoadingSkeletonSpan height="30px" width="50px" loading={true} />
    }
    return (
        // A label around the (visually hidden) checkbox: clicking the track
        // toggles it natively, and it stays a real, focusable switch.
        <label
            className={`relative inline-flex items-center cursor-pointer has-disabled:cursor-not-allowed ${className}`}
        >
            <input
                disabled={disabled}
                checked={!!checked}
                className="sr-only peer"
                id={id}
                role="switch"
                aria-checked={!!checked}
                aria-label={ariaLabel}
                onChange={(e) => onChange(e.target.checked)}
                type="checkbox"
            />

            <div
                className={
                    /* Container */
                    'peer relative h-6 w-11 rounded-full ui-surface-muted peer-checked:bg-primary peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-(--ring) peer-disabled:opacity-50 ' +
                    /* Switch */
                    "after:absolute after:top-[2px] after:left-[2px] after:h-5 after:w-5 after:ui-surface after:content-[''] after:rounded-full after:shadow-[0_2px_4px_rgba(0,0,0,var(--shadow-opacity))] hover:after:shadow-[0_2px_8px_rgba(0,0,0,var(--shadow-opacity-hover))] after:transition-all peer-checked:after:translate-x-full"
                }
            ></div>
        </label>
    )
}
