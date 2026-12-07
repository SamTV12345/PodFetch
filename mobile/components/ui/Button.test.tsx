import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it, vi } from 'vitest'
import { Button, IconButton } from './Button'

describe('Button', () => {
    it('shows its label and reports presses', () => {
        const onPress = vi.fn()
        render(<Button label="Save" onPress={onPress} />)

        fireEvent.click(screen.getByRole('button', { name: 'Save' }))

        expect(onPress).toHaveBeenCalledTimes(1)
    })

    it('ignores presses while loading and says it is busy', () => {
        const onPress = vi.fn()
        render(<Button label="Save" onPress={onPress} loading />)

        const button = screen.getByRole('button', { name: 'Save' })
        fireEvent.click(button)

        expect(onPress).not.toHaveBeenCalled()
        expect(button.getAttribute('aria-busy')).toBe('true')
        expect(button.getAttribute('aria-disabled')).toBe('true')
    })

    it('shows its icon unless it is loading', () => {
        const { rerender, container } = render(<Button label="Play" icon="play" />)
        expect(container.querySelector('[data-icon="play"]')).not.toBeNull()

        rerender(<Button label="Play" icon="play" loading />)
        expect(container.querySelector('[data-icon="play"]')).toBeNull()
    })
})

describe('IconButton', () => {
    it('is named by its accessibility label', () => {
        const onPress = vi.fn()
        render(<IconButton icon="close" accessibilityLabel="Close" onPress={onPress} />)

        fireEvent.click(screen.getByRole('button', { name: 'Close' }))

        expect(onPress).toHaveBeenCalledTimes(1)
    })

    it('does nothing when disabled', () => {
        const onPress = vi.fn()
        render(<IconButton icon="close" accessibilityLabel="Close" onPress={onPress} disabled />)

        fireEvent.click(screen.getByRole('button', { name: 'Close' }))

        expect(onPress).not.toHaveBeenCalled()
    })
})
