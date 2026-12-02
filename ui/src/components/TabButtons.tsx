import { cn } from '@/lib/utils'

export type TabButton<Value extends string> = { value: Value; label: string }

type TabButtonsProps<Value extends string> = {
    tabs: TabButton<Value>[]
    value: Value
    onChange: (value: Value) => void
    /** Underlined tabs, or pills in a tray (e.g. on the full player). */
    variant?: 'underline' | 'pill'
    className?: string
}

/** Tabs within a page or dialog (not routes, see TabNav); the selected one is underlined. */
export const TabButtons = <Value extends string>({
    tabs,
    value,
    onChange,
    variant = 'underline',
    className,
}: TabButtonsProps<Value>) => (
    <div
        role="tablist"
        className={cn(
            'flex flex-wrap text-muted-foreground',
            variant === 'underline' ? 'gap-2 border-b border-border' : 'w-fit gap-0.5 rounded-xl bg-muted p-1',
            className,
        )}
    >
        {tabs.map((tab) => (
            <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={tab.value === value}
                onClick={() => onChange(tab.value)}
                className={cn(
                    'cursor-pointer hover:text-foreground',
                    variant === 'underline'
                        ? 'inline-block px-2 py-4 -mb-px border-b-2 border-transparent'
                        : 'h-8.5 rounded-[9px] px-4 text-sm',
                    tab.value === value &&
                        (variant === 'underline'
                            ? 'border-foreground text-foreground'
                            : 'bg-card font-semibold text-foreground shadow-raised'),
                )}
            >
                {tab.label}
            </button>
        ))}
    </div>
)
