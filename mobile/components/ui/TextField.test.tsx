import { fireEvent, render, screen } from '@testing-library/react-native'
import { TextField } from './TextField'

describe('TextField', () => {
    it('is named by its label and reports typing', async () => {
        const onChangeText = jest.fn()
        await render(<TextField label="Username" value="" onChangeText={onChangeText} />)

        await fireEvent.changeText(screen.getByLabelText('Username'), 'sam')

        expect(screen.getByText('Username')).toBeOnTheScreen()
        expect(onChangeText).toHaveBeenCalledWith('sam')
    })

    it('hides a password until it is revealed', async () => {
        await render(<TextField label="Password" value="secret" onChangeText={() => {}} password />)
        const input = screen.getByLabelText('Password')

        expect(input).toHaveProp('secureTextEntry', true)
        await fireEvent.press(screen.getByRole('button', { name: 'show-password' }))
        expect(input).toHaveProp('secureTextEntry', false)
        await fireEvent.press(screen.getByRole('button', { name: 'hide-password' }))
        expect(input).toHaveProp('secureTextEntry', true)
    })

    it('shows the error instead of the hint', async () => {
        await render(<TextField label="URL" hint="Your server's address" error="Server not found" />)

        expect(screen.getByText('Server not found')).toBeOnTheScreen()
        expect(screen.queryByText("Your server's address")).not.toBeOnTheScreen()
    })
})
