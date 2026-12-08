import { fireEvent, render, screen } from '@testing-library/react-native'
import { Text } from 'react-native'
import { EmptyState, Notice, ProgressBar } from './Feedback'

describe('ProgressBar', () => {
    it.each([
        [42.4, 42],
        [-10, 0],
        [180, 100],
    ])('reports %s percent as %s', async (percent, now) => {
        await render(<ProgressBar percent={percent} />)

        expect(screen.getByRole('progressbar')).toHaveAccessibilityValue({ min: 0, max: 100, now })
    })
})

describe('Notice', () => {
    it('is a button only when it can be pressed', async () => {
        const onPress = jest.fn()
        const { rerender } = await render(<Notice title="Offline" message="Downloads only" />)
        expect(screen.queryByRole('button')).not.toBeOnTheScreen()

        await rerender(<Notice title="Offline" message="Downloads only" onPress={onPress} />)
        await fireEvent.press(screen.getByRole('button'))

        expect(onPress).toHaveBeenCalledTimes(1)
    })
})

describe('EmptyState', () => {
    it('shows title, message and action', async () => {
        await render(
            <EmptyState icon="mic-outline" title="No podcasts" message="Subscribe to one" action={<Text>Add</Text>} />,
        )

        expect(screen.getByText('No podcasts')).toBeOnTheScreen()
        expect(screen.getByText('Subscribe to one')).toBeOnTheScreen()
        expect(screen.getByText('Add')).toBeOnTheScreen()
    })
})
