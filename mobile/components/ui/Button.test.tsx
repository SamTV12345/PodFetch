import { fireEvent, render, screen } from '@testing-library/react-native'
import { Button, IconButton } from './Button'

describe('Button', () => {
    it('shows its label and reports presses', async () => {
        const onPress = jest.fn()
        await render(<Button label="Save" onPress={onPress} />)

        await fireEvent.press(screen.getByRole('button', { name: 'Save' }))

        expect(onPress).toHaveBeenCalledTimes(1)
    })

    it('ignores presses while loading and says it is busy', async () => {
        const onPress = jest.fn()
        await render(<Button label="Save" onPress={onPress} loading />)

        const button = screen.getByRole('button', { name: 'Save' })
        await fireEvent.press(button)

        expect(onPress).not.toHaveBeenCalled()
        expect(button).toBeBusy()
        expect(button).toBeDisabled()
    })

    it('shows its icon unless it is loading', async () => {
        const { rerender } = await render(<Button label="Play" icon="play" />)
        expect(screen.getByTestId('icon-play')).toBeOnTheScreen()

        await rerender(<Button label="Play" icon="play" loading />)
        expect(screen.queryByTestId('icon-play')).not.toBeOnTheScreen()
    })
})

describe('IconButton', () => {
    it('is named by its accessibility label', async () => {
        const onPress = jest.fn()
        await render(<IconButton icon="close" accessibilityLabel="Close" onPress={onPress} />)

        await fireEvent.press(screen.getByRole('button', { name: 'Close' }))

        expect(onPress).toHaveBeenCalledTimes(1)
    })

    it('does nothing when disabled', async () => {
        const onPress = jest.fn()
        await render(<IconButton icon="close" accessibilityLabel="Close" onPress={onPress} disabled />)

        await fireEvent.press(screen.getByRole('button', { name: 'Close' }))

        expect(onPress).not.toHaveBeenCalled()
    })
})
