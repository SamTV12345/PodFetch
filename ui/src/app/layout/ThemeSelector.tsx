import { Toggle } from '@base-ui/react/toggle'
import { ToggleGroup } from '@base-ui/react/toggle-group'
import { Monitor, Moon, Sun } from 'lucide-react'
import { type FC, type ReactNode, useEffect, useState } from 'react'
import { useTranslation } from 'react-i18next'
import {
    applyThemeToDOM,
    getStoredThemePreference,
    onSystemThemeChange,
    setThemePreference,
    type ThemePreference,
} from '@/lib/theme'

const ICON_SIZE = 16

const THEMES: ReadonlyArray<{ icon: ReactNode; translationKey: string; value: ThemePreference }> = [
    { icon: <Monitor size={ICON_SIZE} aria-hidden="true" />, translationKey: 'system', value: 'system' },
    { icon: <Sun size={ICON_SIZE} aria-hidden="true" />, translationKey: 'light', value: 'light' },
    { icon: <Moon size={ICON_SIZE} aria-hidden="true" />, translationKey: 'dark', value: 'dark' },
]

/**
 * Three-way theme switcher. Uses Base UI primitives directly instead of
 * the shadcn ToggleGroupItem wrapper because the shadcn wrapper enforces
 * a "segmented pill" look (data-spacing=0 → rounded-none on inner items,
 * only first/last get rounded ends, fixed h-8 size). That collides with
 * the round icon-button look we want for theme picking.
 */
export const ThemeSelector: FC = () => {
    const [theme, setTheme] = useState<ThemePreference>(getStoredThemePreference())
    const { t } = useTranslation()

    // While following the system, follow its changes too.
    useEffect(
        () =>
            onSystemThemeChange(() => {
                if (getStoredThemePreference() === 'system') {
                    applyThemeToDOM('system')
                }
            }),
        [],
    )

    return (
        <ToggleGroup
            multiple={false}
            value={[theme]}
            onValueChange={(values) => {
                const v = values[0]
                if (v === 'system' || v === 'light' || v === 'dark') {
                    setTheme(v)
                    setThemePreference(v)
                }
            }}
            className="flex items-center rounded-lg border border-border bg-muted p-[3px] gap-0"
            aria-label={t('theme')}
        >
            {THEMES.map((entry) => (
                <Toggle
                    key={entry.value}
                    value={entry.value}
                    aria-label={t(entry.translationKey)}
                    className="grid h-8 flex-1 place-items-center rounded-md text-muted-foreground hover:text-foreground data-[pressed]:bg-card data-[pressed]:text-foreground data-[pressed]:shadow-raised outline-none focus-visible:ring-2 focus-visible:ring-ring transition-colors"
                >
                    {entry.icon}
                </Toggle>
            ))}
        </ToggleGroup>
    )
}
