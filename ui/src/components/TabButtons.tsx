import { cn } from '@/lib/utils'

export type TabButton<Value extends string> = { value: Value; label: string }

type TabButtonsProps<Value extends string> = {
    tabs: TabButton<Value>[]
    value: Value
    onChange: (value: Value) => void
    className?: string
}

/** Tabs within a page or dialog (not routes, see TabNav); the selected one is underlined. */
export const TabButtons = <Value extends string>({ tabs, value, onChange, className }: TabButtonsProps<Value>) => (
    <div role="tablist" className={cn('flex flex-wrap gap-2 border-b border-border text-muted-foreground', className)}>
        {tabs.map((tab) => (
            <button
                key={tab.value}
                type="button"
                role="tab"
                aria-selected={tab.value === value}
                onClick={() => onChange(tab.value)}
                className={cn(
                    'cursor-pointer inline-block px-2 py-4 -mb-px border-b-2 border-transparent hover:text-foreground',
                    tab.value === value && 'border-foreground text-foreground',
                )}
            >
                {tab.label}
            </button>
        ))}
    </div>
)
