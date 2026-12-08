import { fireEvent, render, screen } from '@testing-library/react-native'
import { Text } from 'react-native'
import { ListCard, ListRow } from './Card'

describe('ListCard', () => {
    it('separates its rows and skips the ones that are not rendered', async () => {
        const showDownload = false
        await render(
            <ListCard>
                {showDownload && <ListRow title="Download" />}
                <ListRow title="Share" />
                <ListRow title="Go to podcast" />
                {null}
                <ListRow title="Episode info" />
            </ListCard>,
        )

        expect(screen.queryByText('Download')).not.toBeOnTheScreen()
        expect(screen.getByText('Share')).toBeOnTheScreen()
        // Three rows, two hairlines between them.
        expect(screen.getAllByTestId('list-divider')).toHaveLength(2)
    })
})

describe('ListRow', () => {
    it('navigates on press and shows a chevron', async () => {
        const onPress = jest.fn()
        await render(<ListRow title="Users" subtitle="Manage users" onPress={onPress} />)

        await fireEvent.press(screen.getByRole('button'))

        expect(onPress).toHaveBeenCalledTimes(1)
        expect(screen.getByText('Manage users')).toBeOnTheScreen()
        expect(screen.getByTestId('icon-chevron-forward')).toBeOnTheScreen()
    })

    it('shows a lock instead of the chevron and ignores presses when disabled', async () => {
        const onPress = jest.fn()
        await render(<ListRow title="Users" onPress={onPress} disabled />)

        await fireEvent.press(screen.getByRole('button'))

        expect(onPress).not.toHaveBeenCalled()
        expect(screen.getByTestId('icon-lock-closed-outline')).toBeOnTheScreen()
    })

    it('puts a trailing element in place of the chevron', async () => {
        await render(<ListRow title="Offline mode" onPress={() => {}} trailing={<Text>switch</Text>} />)

        expect(screen.getByText('switch')).toBeOnTheScreen()
        expect(screen.queryByTestId('icon-chevron-forward')).not.toBeOnTheScreen()
    })
})
