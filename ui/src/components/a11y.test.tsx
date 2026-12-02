import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { IconButton } from './IconButton'
import { Switcher } from './Switcher'

const LabelledSwitch = () => {
    const [on, setOn] = useState(false)
    return (
        <>
            <label htmlFor="auto">Auto update</label>
            <Switcher id="auto" checked={on} onChange={setOn} />
        </>
    )
}

describe('IconButton', () => {
    it('is a named button that works with the keyboard', async () => {
        const onClick = vi.fn()
        render(
            <IconButton label="Mark as played" onClick={onClick}>
                <svg aria-hidden="true" />
            </IconButton>,
        )

        const button = screen.getByRole('button', { name: 'Mark as played' })
        expect(button).toHaveAttribute('type', 'button')
        await userEvent.tab()
        expect(button).toHaveFocus()
        await userEvent.keyboard('{Enter}')

        expect(onClick).toHaveBeenCalledTimes(1)
    })
})

describe('Switcher', () => {
    it('is a labelled switch that toggles with the space bar', async () => {
        render(<LabelledSwitch />)

        const toggle = screen.getByRole('switch', { name: 'Auto update' })
        expect(toggle).not.toBeChecked()
        await userEvent.tab()
        expect(toggle).toHaveFocus()
        await userEvent.keyboard(' ')

        expect(toggle).toBeChecked()
    })

    it('toggles once per click on its track', async () => {
        const onChange = vi.fn()
        render(<Switcher id="x" checked={false} onChange={onChange} />)

        await userEvent.click(screen.getByRole('switch').parentElement as HTMLElement)

        expect(onChange).toHaveBeenCalledTimes(1)
        expect(onChange).toHaveBeenCalledWith(true)
    })
})
