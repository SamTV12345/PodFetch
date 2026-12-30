import { type DragEvent, useState } from 'react'

/** A copy of `items` with the one at `from` moved to `to`; places outside the list change nothing. */
export const moved = <T>(items: readonly T[], from: number, to: number): T[] => {
    const next = [...items]
    if (from === to || !(from in next) || !(to in next)) return next
    next.splice(to, 0, ...next.splice(from, 1))
    return next
}

/**
 * Lets the user put a list in order. Spread `dragProps(index)` on a row to
 * drag it with the mouse; buttons that call `move` do the same for keyboards
 * and touch screens.
 */
export const useReorder = <T>(items: readonly T[], onChange: (items: T[]) => void) => {
    const [dragged, setDragged] = useState<number>()

    const move = (from: number, to: number) => {
        if (from !== to && to in items) onChange(moved(items, from, to))
    }

    const dragProps = (index: number) => ({
        draggable: true,
        onDragStart: (event: DragEvent) => {
            event.dataTransfer.effectAllowed = 'move'
            setDragged(index)
        },
        onDragOver: (event: DragEvent) => {
            if (dragged !== undefined && dragged !== index) event.preventDefault()
        },
        onDrop: (event: DragEvent) => {
            event.preventDefault()
            if (dragged !== undefined) move(dragged, index)
            setDragged(undefined)
        },
        onDragEnd: () => setDragged(undefined),
    })

    return { move, dragProps, dragged }
}
