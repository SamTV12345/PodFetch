import { Checkbox as BaseCheckbox } from '@base-ui/react/checkbox'
import { Check } from 'lucide-react'
import { cn } from '@/lib/utils'

type CustomCheckboxProps = {
    className?: string
    id?: string
    name?: string
    onChange?: (checked: boolean) => void
    value?: boolean
    /** Name for screen readers when no <label htmlFor={id}> points at the checkbox. */
    'aria-label'?: string
}

export const CustomCheckbox = ({
    className,
    id,
    name,
    onChange,
    value,
    'aria-label': ariaLabel,
}: CustomCheckboxProps) => (
    <BaseCheckbox.Root
        checked={value}
        onCheckedChange={onChange}
        aria-label={ariaLabel}
        className={cn(
            'align-middle bg-field border border-input data-[checked]:bg-primary data-[checked]:border-primary h-6 w-6 rounded-sm focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring',
            className,
        )}
        id={id}
        name={name}
    >
        <BaseCheckbox.Indicator>
            <Check size={18} className="text-primary-foreground" aria-hidden="true" />
        </BaseCheckbox.Indicator>
    </BaseCheckbox.Root>
)
