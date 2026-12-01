import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { describe, expect, it, vi } from 'vitest'
import { useKeyDown } from './useKeyDown'

const Shortcut = ({ onPress, whileFocused }: { onPress: () => void; whileFocused?: boolean }) => {
    useKeyDown([' '], onPress, { whileFocused })
    return (
        <>
            <button type="button">Mark as played</button>
            <textarea aria-label="Notes" />
        </>
    )
}

describe('useKeyDown', () => {
    it('fires on the page', async () => {
        const onPress = vi.fn()
        render(<Shortcut onPress={onPress} />)

        await userEvent.keyboard(' ')

        expect(onPress).toHaveBeenCalledTimes(1)
    })

    it('leaves Space to a focused button and to text fields', async () => {
        const onPress = vi.fn()
        const onButton = vi.fn()
        render(<Shortcut onPress={onPress} />)
        screen.getByRole('button').addEventListener('click', onButton)

        screen.getByRole('button').focus()
        await userEvent.keyboard(' ')
        await userEvent.type(screen.getByRole('textbox', { name: 'Notes' }), 'a b')

        expect(onPress).not.toHaveBeenCalled()
        expect(onButton).toHaveBeenCalledTimes(1)
        expect(screen.getByRole('textbox', { name: 'Notes' })).toHaveValue('a b')
    })

    it('can fire while a control has the focus', async () => {
        const onPress = vi.fn()
        render(<Shortcut onPress={onPress} whileFocused />)

        screen.getByRole('button').focus()
        await userEvent.keyboard(' ')

        expect(onPress).toHaveBeenCalledTimes(1)
    })
})
