import { useEffect, useEffectEvent } from 'react'

type KeyDownOptions = {
    /** Only with the Ctrl key held down. */
    ctrl?: boolean
    /**
     * Also while a field, button or other control has the focus. Off for
     * global shortcuts, so typing (or Space on a button) keeps working.
     */
    whileFocused?: boolean
}

/** Whether the key press belongs to the focused element rather than a page-wide shortcut. */
const belongsToFocusedControl = (target: EventTarget | null) =>
    target instanceof HTMLElement &&
    (target.isContentEditable ||
        target.closest('input, textarea, select, button, a[href], [role="slider"], [role="switch"], [role="tab"]') !==
            null)

/** Calls `handler` when one of `keys` is pressed anywhere on the page. */
export const useKeyDown = (
    keys: string[],
    handler: () => void,
    { ctrl = false, whileFocused = false }: KeyDownOptions = {},
) => {
    const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
        if (!keys.includes(event.key) || event.ctrlKey !== ctrl) {
            return
        }
        if (!whileFocused && belongsToFocusedControl(event.target)) {
            return
        }
        event.preventDefault()
        handler()
    })

    useEffect(() => {
        document.addEventListener('keydown', onKeyDown)
        return () => document.removeEventListener('keydown', onKeyDown)
    }, [])
}
