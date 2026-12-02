import { cn } from '@/lib/utils'

type SegmentedControlProps<T extends string> = {
    /** Name of the group for screen readers. */
    label: string
    options: ReadonlyArray<{ value: T; label: string }>
    value: T
    onChange: (value: T) => void
    className?: string
}

/** A few mutually exclusive choices side by side, e.g. a list filter. */
export const SegmentedControl = <T extends string>({
    label,
    options,
    value,
    onChange,
    className,
}: SegmentedControlProps<T>) => (
    <fieldset className={cn('flex rounded-lg border border-border bg-muted p-[3px]', className)}>
        <legend className="sr-only">{label}</legend>
        {options.map((option) => (
            <button
                key={option.value}
                type="button"
                aria-pressed={option.value === value}
                onClick={() => onChange(option.value)}
                className={cn(
                    'h-7.5 rounded-[7px] px-3 text-[0.8125rem] text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring',
                    option.value === value && 'bg-card font-semibold text-foreground shadow-raised',
                )}
            >
                {option.label}
            </button>
        ))}
    </fieldset>
)
