import { CircleCheckIcon, InfoIcon, Loader2Icon, OctagonXIcon, TriangleAlertIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Toaster as Sonner, type ToasterProps } from 'sonner'

/**
 * Observe the `.dark` class on <html> so the Sonner toaster stays in
 * sync with PodFetch's own theme switch (utils/theme.ts toggles the
 * class directly; we don't use next-themes).
 */
const readDocumentTheme = (): 'light' | 'dark' =>
    typeof document !== 'undefined' && document.documentElement.classList.contains('dark') ? 'dark' : 'light'

function useDocumentTheme(): 'light' | 'dark' {
    const [theme, setTheme] = useState<'light' | 'dark'>(readDocumentTheme)

    useEffect(() => {
        const observer = new MutationObserver(() => setTheme(readDocumentTheme()))
        observer.observe(document.documentElement, {
            attributes: true,
            attributeFilter: ['class'],
        })
        return () => observer.disconnect()
    }, [])

    return theme
}

const Toaster = ({ ...props }: ToasterProps) => {
    const theme = useDocumentTheme()

    return (
        <Sonner
            theme={theme}
            className="toaster group"
            icons={{
                success: <CircleCheckIcon className="size-4" />,
                info: <InfoIcon className="size-4" />,
                warning: <TriangleAlertIcon className="size-4" />,
                error: <OctagonXIcon className="size-4" />,
                loading: <Loader2Icon className="size-4 animate-spin" />,
            }}
            style={
                {
                    '--normal-bg': 'var(--popover)',
                    '--normal-text': 'var(--popover-foreground)',
                    '--normal-border': 'var(--border)',
                    '--success-bg': 'var(--color-emerald-600)',
                    '--success-text': 'var(--color-white)',
                    '--error-bg': 'var(--destructive)',
                    '--error-text': 'var(--destructive-foreground)',
                    '--border-radius': 'var(--radius)',
                } as React.CSSProperties
            }
            toastOptions={{
                classNames: {
                    toast: 'cn-toast',
                },
            }}
            {...props}
        />
    )
}

export { Toaster }
